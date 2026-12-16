package com.busbattle.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Reads a YouTube live chat and reports each comment, Super Chat, Super Sticker and membership as the same JSON
 * events the games already understand.
 *
 * Two ways in:
 *  - with a YouTube Data API key (the "Clave API de YouTube" box): Google's official, documented API. Slower polls
 *    (every 6 s or more, to stay inside the free daily quota) but the approved way to read chat. It also gives the
 *    live's viewer count and total likes ("stats" events) and the channel's own name and photo ("host").
 *    While the channel is not live yet it checks the channel's newest uploads every 30 s (2 quota units, not the
 *    100 of a search), so opening the app an hour before the live costs about 240 of the 10 000 daily units.
 *    If the key stops working (daily quota used up, key invalid or refused) the reader switches by itself to the
 *    web reader for the rest of the session and says so in the log: the games never go silent mid-live.
 *  - without a key: the web reader (what the YouTube chat page itself does). No setup, faster, but it is not an
 *    access method YouTube approves for third-party apps and it can break whenever YouTube changes its page.
 *
 * Extra events besides chat/gift: "join" (someone received a gifted membership), "host", "stats", and "remove"
 * (a moderator deleted a message or removed / timed out a person: games take their words / their turn off the screen;
 * nothing is blocked for good, because YouTube itself stops a banned person's messages from reaching the chat).
 *
 * Reconnects: only the very first page after the app connects is treated as old history. After a network drop the
 * first page is processed normally (the ids already handled are skipped), so a Super Chat sent during the gap is
 * still thanked; plain comments older than 20 s are skipped, so nobody "joins" long after they wrote.
 */
public final class YouTubeChat implements LiveSource {

    String base = "https://www.youtube.com";                      // overridable for tests
    String apiBase = "https://www.googleapis.com/youtube/v3/";    // overridable for tests
    int retrySeconds = 15;
    /** Reconnect catch-up: comments older than this are not replayed (paid events and memberships always are). */
    static final long CATCHUP_CHAT_MS = 20000;
    /** Page modes: normal, first page ever (history: remember, do not score), first page after a reconnect. */
    static final int LIVE = 0, HISTORY = 1, CATCHUP = 2;
    /** Official API: never poll faster than this (about 3 h of live a day on the free 10 000-unit quota). */
    long apiMinPollMs = 6000;
    private static final long API_STATS_MS = 60000;

    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");

    private final String input, key;
    private final TikTokLive.Listener out;
    private final OkHttpClient http = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build();
    private final LinkedHashSet<String> seen = new LinkedHashSet<>();
    private volatile boolean running;
    private volatile boolean hostSent;
    private volatile boolean everConnected;   // false until the first chat page has been read once
    private volatile String foundVid;         // official mode: the live found, reused on reconnect (no lookup cost)
    private String channelId, uploads;        // official mode: looked up once per session (1 unit)
    private int misses, searches;             // official mode: uploads checks that found nothing; searches made (100 units each)
    private long lastSearch;
    /** Official mode: a search (100 units) is the last resort: only after 3 min of empty uploads checks, at most every 10 min, 3 per session. */
    static final int MAX_SEARCHES = 3;
    static final long SEARCH_GAP_MS = 600000;
    private Thread thread;

    public YouTubeChat(String input, TikTokLive.Listener out) { this(input, "", out); }

    public YouTubeChat(String input, String key, TikTokLive.Listener out) {
        this.input = input == null ? "" : input.trim();
        this.key = key == null ? "" : key.trim();
        this.out = out;
    }

    @Override public synchronized void start() {
        if (running) return;
        running = true;
        thread = new Thread(this::loop, "youtube-chat");
        thread.setDaemon(true);
        thread.start();
    }

    @Override public synchronized void stop() {
        running = false;
        if (thread != null) thread.interrupt();
    }

    // ---------------------------------------------------------------- what the user typed

    /** An 11-character video id, or null when the input names a channel. */
    static String videoId(String s) {
        s = s.trim();
        if (s.matches("[A-Za-z0-9_-]{11}")) return s;
        Matcher m = Pattern.compile("(?:youtu\\.be/|[?&]v=|/(?:live|shorts|embed)/)([A-Za-z0-9_-]{11})").matcher(s);
        return m.find() ? m.group(1) : null;
    }

    /** The channel path for "/live": "@handle", "channel/UC…", "c/name" or "user/name". */
    static String channelPath(String s) {
        s = s.trim().replaceFirst("(?i)^https?://", "").replaceFirst("(?i)^(www\\.|m\\.)?youtube\\.com/?", "");
        s = s.replaceAll("[?#].*$", "").replaceAll("/+$", "").replaceAll("/(live|streams|videos|featured)$", "");
        if (s.isEmpty()) return null;
        if (s.startsWith("@") || s.startsWith("channel/") || s.startsWith("c/") || s.startsWith("user/")) return s;
        if (s.startsWith("UC") && s.length() == 24) return "channel/" + s;
        if (!s.contains("/")) return "@" + s;
        return null;
    }

    // ---------------------------------------------------------------- main loop

    private void loop() {
        int fails = 0;
        boolean api = !key.isEmpty();
        log(api ? "Modo oficial: API de datos de YouTube (con tu clave)" : "Modo lector web (sin clave)");
        while (running) {
            String why;
            int wait;
            try {
                why = api ? sessionApi() : session();
                fails = 0;
                foundVid = null;               // the session ended normally: the live is over, look for the next one
                wait = retrySeconds;
            } catch (InterruptedException e) {
                break;
            } catch (NotLive e) {
                why = e.getMessage();          // not live yet: look again in 30 s (official mode: 2 units, not a search)
                fails = 0;
                wait = 30;
            } catch (KeyGone e) {
                // quota used up, key invalid or refused: never leave the games silent mid-live, carry on without the key
                why = e.getMessage() + " · sigo con el lector web hasta que vuelvas a conectar";
                api = false;
                everConnected = false;         // the web reader's ids differ from the API's: its first page is history, so nothing is thanked twice
                fails = 0;
                wait = 3;
                status(false, "Clave API sin servicio: paso al lector web");
            } catch (Exception e) {
                why = e.getMessage() == null ? e.toString() : e.getMessage();
                if (e instanceof Ended) foundVid = null;
                fails++;
                // A network blip (Wi-Fi to mobile data…) is retried after 3 s, then 20, 30… up to 60 s.
                wait = fails == 1 ? 3 : Math.min(60, 10 * fails);
            }
            if (!running) break;
            hostSent = false;
            log(why + " · reintento en " + wait + " s");
            status(false, "Sin conexión: " + cut(why, 140));
            try { Thread.sleep(wait * 1000L); } catch (InterruptedException e) { break; }
        }
    }

    // ---------------------------------------------------------------- official API (with a key)

    private String sessionApi() throws Exception {
        String vid = videoId(input);
        if (vid == null) vid = foundVid;
        if (vid == null) {
            String ch = channelPath(input);
            if (ch == null) throw new IOException("Escribe tu canal (@usuario) o el enlace del directo");
            if (uploads == null) {   // once per session: the channel id and its uploads list (1 unit)
                String q = ch.startsWith("channel/") ? "id=" + enc(ch.substring(8))
                        : ch.startsWith("@") ? "forHandle=" + enc(ch)
                        : ch.startsWith("user/") ? "forUsername=" + enc(ch.substring(5)) : null;
                if (q == null) throw new IOException("Con clave de API escribe @usuario o pega el enlace del directo");
                JSONObject c = first(api("channels?part=contentDetails&" + q));
                if (c == null) throw new IOException("No existe el canal " + ch);
                channelId = c.getString("id");
                JSONObject rp = c.optJSONObject("contentDetails");
                rp = rp == null ? null : rp.optJSONObject("relatedPlaylists");
                uploads = rp == null ? "" : rp.optString("uploads", "");
            }
            status(false, "Buscando el directo de " + ch);
            vid = uploads.isEmpty() ? null : liveInUploads();                    // 2 units
            long now = System.currentTimeMillis();
            if (vid == null && ++misses >= 6 && searches < MAX_SEARCHES && now - lastSearch >= SEARCH_GAP_MS) {
                searches++;                                                       // last resort: 100 units
                lastSearch = now;
                log("Búsqueda del directo con la API (" + searches + "/" + MAX_SEARCHES + ", 100 unidades)");
                JSONObject s = first(api("search?part=id&type=video&eventType=live&channelId=" + enc(channelId)));
                if (s != null) vid = s.getJSONObject("id").getString("videoId");
            }
            if (vid == null) throw new NotLive("El canal " + ch + " no está en directo ahora · miro otra vez en 30 s");
            misses = 0;
            foundVid = vid;
        }
        status(false, "Abriendo el chat del directo " + vid);
        JSONObject v = video(vid);
        JSONObject ls = v.optJSONObject("liveStreamingDetails");
        String chatId = ls == null ? "" : ls.optString("activeLiveChatId", "");
        if (chatId.isEmpty()) throw new Ended("Este vídeo no tiene chat en directo activo (¿ha terminado, o está marcado «para niños»?)");
        JSONObject sn = v.optJSONObject("snippet");
        String owner = sn == null ? "" : sn.optString("channelId", "");
        if (!owner.isEmpty()) {
            JSONObject c = first(api("channels?part=snippet&id=" + enc(owner)));
            JSONObject cs = c == null ? null : c.optJSONObject("snippet");
            if (cs != null) host(owner, cs.optString("title"), lastThumb(cs.optJSONObject("thumbnails")));
        }
        stats(v);

        log("Chat del directo " + vid + " abierto (API oficial)");
        status(true, "Conectado al chat de YouTube");
        String page = null;
        int mode = everConnected ? CATCHUP : HISTORY;
        long statsAt = System.currentTimeMillis();
        while (running) {
            JSONObject r = api("liveChat/messages?part=snippet,authorDetails&maxResults=2000&liveChatId=" + enc(chatId)
                    + (page == null ? "" : "&pageToken=" + enc(page)));
            JSONArray items = r.optJSONArray("items");
            // The first answer repeats recent history. First connect: remember it, score nothing.
            // Reconnect: handle what was missed during the gap (ids already handled are skipped).
            if (items != null) for (int i = 0; i < items.length(); i++) handleApi(items.optJSONObject(i), mode);
            mode = LIVE;
            everConnected = true;
            if (r.has("offlineAt")) return "El directo ha terminado";
            String np = r.optString("nextPageToken", "");
            if (!np.isEmpty()) page = np;
            if (System.currentTimeMillis() - statsAt >= API_STATS_MS) {
                statsAt = System.currentTimeMillis();
                try { stats(video(vid)); } catch (IOException e) { log("Estadísticas: " + e.getMessage()); }
            }
            Thread.sleep(Math.max(apiMinPollMs, r.optLong("pollingIntervalMillis", apiMinPollMs)));
        }
        return "Detenido";
    }

    private JSONObject video(String vid) throws IOException {
        JSONObject v = first(api("videos?part=snippet,liveStreamingDetails,statistics&id=" + enc(vid)));
        if (v == null) throw new IOException("No existe el vídeo " + vid + " (¿es privado?)");
        return v;
    }

    /** Viewers watching now and the live's total likes; -1 when the channel hides them. Real numbers only. */
    private void stats(JSONObject v) {
        try {
            JSONObject ls = v.optJSONObject("liveStreamingDetails"), st = v.optJSONObject("statistics");
            long viewers = ls == null ? -1 : parseLong(ls.optString("concurrentViewers", ""));
            long likes = st == null ? -1 : parseLong(st.optString("likeCount", ""));
            send(new JSONObject().put("type", "stats").put("viewers", viewers).put("likes", likes));
        } catch (Exception ignored) {}
    }

    void handleApi(JSONObject m, int mode) {
        if (m == null) return;
        if (!fresh(m.optString("id", "")) || mode == HISTORY) return;
        String id = m.optString("id", "");
        try {
            JSONObject s = m.optJSONObject("snippet");
            if (s == null) return;
            boolean old = stale(mode, isoMs(s.optString("publishedAt", "")));
            JSONObject a = m.optJSONObject("authorDetails");
            JSONObject who = a == null ? person("", "", "")
                    : person(a.optString("channelId"), a.optString("displayName"), a.optString("profileImageUrl"));
            if (a != null) {
                badges(who, a.optBoolean("isChatSponsor"), a.optBoolean("isChatModerator"), a.optBoolean("isChatOwner"));
                if (a.optBoolean("isChatOwner")) hostOnce(who);
            }
            switch (s.optString("type")) {
                case "textMessageEvent": {
                    if (old) break;
                    JSONObject d = s.optJSONObject("textMessageDetails");
                    chat(who, id, d != null ? d.optString("messageText") : s.optString("displayMessage"));
                    break;
                }
                case "superChatEvent": {
                    JSONObject d = s.optJSONObject("superChatDetails");
                    if (d == null) break;
                    double eur = eur(d.optLong("amountMicros") / 1e6, d.optString("currency"), d.optString("amountDisplayString"));
                    paid(who, id, "Super Chat", d.optString("amountDisplayString"), coinsFor(eur), colorFor(eur), "", "💬", d.optString("userComment"));
                    break;
                }
                case "superStickerEvent": {
                    JSONObject d = s.optJSONObject("superStickerDetails");
                    if (d == null) break;
                    double eur = eur(d.optLong("amountMicros") / 1e6, d.optString("currency"), d.optString("amountDisplayString"));
                    // the API sends only the sticker's id and alt text, no picture: the card shows 🎨 (the web reader has the image)
                    paid(who, id, "Super Sticker", d.optString("amountDisplayString"), coinsFor(eur), colorFor(eur), "", "🎨", "");
                    break;
                }
                case "newSponsorEvent":
                    member(who, "Nuevo miembro", 1);
                    break;
                case "memberMilestoneChatEvent": {
                    JSONObject d = s.optJSONObject("memberMilestoneChatDetails");
                    int months = d == null ? 0 : d.optInt("memberMonth");
                    String c = d == null ? "" : d.optString("userComment");
                    if (!c.isEmpty()) chat(new JSONObject(who.toString()), id, c);
                    member(who, months > 0 ? "Miembro · " + months + " meses" : "Miembro", 1);
                    break;
                }
                case "membershipGiftingEvent": {
                    JSONObject d = s.optJSONObject("membershipGiftingDetails");
                    member(who, "Membresías regaladas", Math.max(1, d == null ? 1 : d.optInt("giftMembershipsCount", 1)));
                    break;
                }
                case "giftMembershipReceivedEvent":
                    send(who.put("type", "join").put("member", true));
                    break;
                case "messageDeletedEvent": {
                    JSONObject d = s.optJSONObject("messageDeletedDetails");
                    if (d != null) removeMsg(d.optString("deletedMessageId"));
                    break;
                }
                case "userBannedEvent": {
                    JSONObject d = s.optJSONObject("userBannedDetails");
                    JSONObject b = d == null ? null : d.optJSONObject("bannedUserDetails");
                    // permanent ban or timeout: either way the person leaves the games now; YouTube itself keeps a
                    // banned person's messages out of the chat, and a timed-out person is welcome back when it ends
                    if (b != null) removeUser(b.optString("channelId"), "permanent".equals(d.optString("banType"))
                            ? "permanente" : d.optLong("banDurationSeconds") + " s");
                    break;
                }
                default:
                    break;
            }
        } catch (Exception e) {
            log("Mensaje no leído: " + e.getMessage());
        }
    }

    private JSONObject api(String path) throws IOException {
        String url = apiBase + path + (path.contains("?") ? "&" : "?") + "key=" + enc(key);
        Request req = new Request.Builder().url(url).header("Accept", "application/json").build();
        try (Response res = http.newCall(req).execute()) {
            String body = res.body() == null ? "" : res.body().string();
            if (res.code() >= 400) {
                String why = apiError(res.code(), body);
                String rs = apiReason(body);
                if (res.code() == 401 || rs.equals("quotaExceeded") || rs.equals("dailyLimitExceeded") || rs.equals("keyInvalid")
                        || rs.equals("forbidden") || rs.equals("insufficientPermissions") || rs.equals("accessNotConfigured")) throw new KeyGone(why);
                if (body.contains("liveChatEnded") || body.contains("liveChatNotFound") || body.contains("liveChatDisabled")) throw new Ended(why);
                throw new IOException(why);
            }
            try { return new JSONObject(body); } catch (Exception e) { throw new IOException("Respuesta no válida de la API de YouTube"); }
        }
    }

    static String apiReason(String body) {
        try { return new JSONObject(body).getJSONObject("error").getJSONArray("errors").getJSONObject(0).optString("reason", ""); } catch (Exception e) { return ""; }
    }

    static String apiError(int code, String body) {
        String reason = apiReason(body);
        switch (reason) {
            case "quotaExceeded":
            case "dailyLimitExceeded":
                return "Se acabó la cuota diaria de tu clave de API (vuelve a medianoche de California, las 9:00 en España)";
            case "liveChatDisabled":
                return "El chat de este directo está desactivado (¿marcado «para niños» o chat apagado?)";
            case "liveChatEnded":
                return "El directo ha terminado";
            case "liveChatNotFound":
                return "No se encuentra el chat del directo";
            case "keyInvalid":
                return "La clave de API no es válida (cópiala otra vez desde Google Cloud)";
            case "forbidden":
            case "insufficientPermissions":
                return "Google no deja leer este chat con esta clave de API (" + code + ")";
            case "accessNotConfigured":
                return "La API de datos de YouTube no está activada en tu proyecto de Google Cloud";
            case "rateLimitExceeded":
                return "Demasiadas peticiones a la API de YouTube";
            default:
                return "La API de YouTube respondió " + code + (reason.isEmpty() ? "" : " (" + reason + ")");
        }
    }

    /** The newest 5 uploads of the channel (a live in progress is listed there): the one live now with an open chat. 2 units. */
    private String liveInUploads() throws IOException {
        JSONArray it = api("playlistItems?part=contentDetails&maxResults=5&playlistId=" + enc(uploads)).optJSONArray("items");
        if (it == null || it.length() == 0) return null;
        StringBuilder ids = new StringBuilder();
        for (int i = 0; i < it.length(); i++) {
            JSONObject cd = it.optJSONObject(i) == null ? null : it.optJSONObject(i).optJSONObject("contentDetails");
            if (cd != null && !cd.optString("videoId").isEmpty()) ids.append(ids.length() == 0 ? "" : ",").append(cd.optString("videoId"));
        }
        if (ids.length() == 0) return null;
        JSONArray vs = api("videos?part=snippet,liveStreamingDetails&id=" + enc(ids.toString())).optJSONArray("items");
        if (vs != null) for (int i = 0; i < vs.length(); i++) {
            JSONObject x = vs.optJSONObject(i);
            JSONObject sn = x == null ? null : x.optJSONObject("snippet"), ls = x == null ? null : x.optJSONObject("liveStreamingDetails");
            if (sn != null && ls != null && "live".equals(sn.optString("liveBroadcastContent")) && !ls.optString("activeLiveChatId", "").isEmpty())
                return x.optString("id");
        }
        return null;
    }

    /** The live (or its chat) is gone: forget the live found so the next attempt looks again. */
    static final class Ended extends IOException { Ended(String m) { super(m); } }
    /** The channel is not live yet: a normal state before the live, retried calmly every 30 s. */
    static final class NotLive extends IOException { NotLive(String m) { super(m); } }
    /** The key cannot serve today (quota used up, invalid, refused): the reader carries on with the web reader. */
    static final class KeyGone extends IOException { KeyGone(String m) { super(m); } }

    private static JSONObject first(JSONObject r) {
        JSONArray it = r == null ? null : r.optJSONArray("items");
        return it == null || it.length() == 0 ? null : it.optJSONObject(0);
    }

    // ---------------------------------------------------------------- web reader (no key)

    private String session() throws Exception {
        String vid = videoId(input);
        if (vid == null) {
            String ch = channelPath(input);
            if (ch == null) throw new IOException("Escribe tu canal (@usuario) o el enlace del directo");
            status(false, "Buscando el directo de " + ch);
            String page = get(base + "/" + ch + "/live");
            Matcher m = Pattern.compile("\"currentVideoEndpoint\":\\{.*?\"videoId\":\"([A-Za-z0-9_-]{11})\"", Pattern.DOTALL).matcher(page);
            if (m.find()) vid = m.group(1);
            else {
                m = Pattern.compile("<link rel=\"canonical\" href=\"https://www\\.youtube\\.com/watch\\?v=([A-Za-z0-9_-]{11})\"").matcher(page);
                if (m.find()) vid = m.group(1);
            }
            if (vid == null) throw new NotLive("El canal " + ch + " no está en directo ahora · miro otra vez en 30 s");
        }
        status(false, "Abriendo el chat del directo " + vid);
        String page = get(base + "/live_chat?is_popout=1&v=" + vid);
        String key = find(page, "\"INNERTUBE_API_KEY\":\"([^\"]+)\"");
        String ver = find(page, "\"INNERTUBE_CLIENT_VERSION\":\"([^\"]+)\"");
        Matcher dm = Pattern.compile("(?:window\\[\"ytInitialData\"\\]|var ytInitialData)\\s*=\\s*(\\{.*?\\});\\s*</script>", Pattern.DOTALL).matcher(page);
        if (key == null || ver == null || !dm.find())
            throw new IOException("Este vídeo no tiene chat en directo (¿ha terminado el directo, está marcado «para niños» o el chat está desactivado?)");
        JSONObject chat = new JSONObject(dm.group(1)).optJSONObject("contents");
        chat = chat == null ? null : chat.optJSONObject("liveChatRenderer");
        if (chat == null) throw new IOException("Este vídeo no tiene chat en directo");
        String cont = liveChatContinuation(chat);
        if (cont == null) throw new IOException("No se encontró el chat en directo");

        log("Chat del directo " + vid + " abierto");
        status(true, "Conectado al chat de YouTube");
        int mode = everConnected ? CATCHUP : HISTORY;
        long statsAt = 0;
        while (running) {
            /* viewers watching now, every 30 s, from the same public metadata the watch page shows (web reader) */
            if (System.currentTimeMillis() - statsAt > 30000) { statsAt = System.currentTimeMillis(); webViewers(key, ver, vid); }
            JSONObject body = new JSONObject()
                    .put("context", new JSONObject().put("client", new JSONObject().put("clientName", "WEB").put("clientVersion", ver).put("hl", "es").put("gl", "ES")))
                    .put("continuation", cont);
            JSONObject res = new JSONObject(post(base + "/youtubei/v1/live_chat/get_live_chat?key=" + key + "&prettyPrint=false", body.toString()));
            JSONObject lc = res.optJSONObject("continuationContents");
            lc = lc == null ? null : lc.optJSONObject("liveChatContinuation");
            if (lc == null) return "El directo ha terminado";
            JSONArray actions = lc.optJSONArray("actions");
            // The first answer repeats recent history. First connect: remember it, score nothing.
            // Reconnect: handle what was missed during the gap (ids already handled are skipped).
            if (actions != null) for (int i = 0; i < actions.length(); i++) handle(actions.optJSONObject(i), mode);
            mode = LIVE;
            everConnected = true;
            JSONArray cs = lc.optJSONArray("continuations");
            JSONObject next = cs == null ? null : cs.optJSONObject(0);
            if (next == null) return "El directo ha terminado";
            JSONObject data = null;
            for (Iterator<String> it = next.keys(); it.hasNext(); ) { JSONObject o = next.optJSONObject(it.next()); if (o != null && o.has("continuation")) { data = o; break; } }
            if (data == null) return "El directo ha terminado";
            cont = data.getString("continuation");
            // poll about once a second (like an open chat tab), so an answer reaches the game ~1 s after YouTube has it
            long wait = Math.max(700, Math.min(1200, data.optLong("timeoutMs", 1000)));
            Thread.sleep(wait);
        }
        return "Detenido";
    }

    /** Web reader: the live's "watching now" count from the watch page's metadata update; sent as a stats event (likes unknown = -1). */
    private void webViewers(String key, String ver, String vid) {
        try {
            JSONObject body = new JSONObject().put("context", new JSONObject().put("client", new JSONObject().put("clientName", "WEB").put("clientVersion", ver).put("hl", "es").put("gl", "ES"))).put("videoId", vid);
            JSONObject res = new JSONObject(post(base + "/youtubei/v1/updated_metadata?key=" + key + "&prettyPrint=false", body.toString()));
            JSONArray acts = res.optJSONArray("actions");
            if (acts == null) return;
            for (int i = 0; i < acts.length(); i++) {
                JSONObject u = acts.optJSONObject(i) == null ? null : acts.optJSONObject(i).optJSONObject("updateViewershipAction");
                JSONObject vc = u == null ? null : u.optJSONObject("viewCount");
                vc = vc == null ? null : vc.optJSONObject("videoViewCountRenderer");
                if (vc == null || !vc.optBoolean("isLive", false)) continue;   /* only "watching now", never the video's total views */
                JSONObject t = vc.optJSONObject("viewCount");
                String txt = "";
                if (t != null) { txt = t.optString("simpleText", ""); JSONArray runs = t.optJSONArray("runs"); if (txt.isEmpty() && runs != null) for (int k = 0; k < runs.length(); k++) txt += runs.optJSONObject(k) == null ? "" : runs.optJSONObject(k).optString("text", ""); }
                Matcher nm = Pattern.compile("[0-9][0-9.,\\u00a0 ]*").matcher(txt);
                String raw = nm.find() ? nm.group().replaceAll("[^0-9]", "") : "";
                if (raw.isEmpty()) return;
                send(new JSONObject().put("type", "stats").put("viewers", Long.parseLong(raw)).put("likes", -1));
                return;
            }
        } catch (Exception ignored) {}
    }

    /** Prefer "Live chat" (every message) over "Top chat" (filtered by YouTube). */
    static String liveChatContinuation(JSONObject chat) {
        try {
            JSONArray items = chat.getJSONObject("header").getJSONObject("liveChatHeaderRenderer").getJSONObject("viewSelector")
                    .getJSONObject("sortFilterSubMenuRenderer").getJSONArray("subMenuItems");
            JSONObject last = items.getJSONObject(items.length() - 1).getJSONObject("continuation");
            for (Iterator<String> it = last.keys(); it.hasNext(); ) {
                JSONObject o = last.optJSONObject(it.next());
                if (o != null && o.has("continuation")) return o.getString("continuation");
            }
        } catch (Exception ignored) {}
        JSONArray cs = chat.optJSONArray("continuations");
        JSONObject c = cs == null ? null : cs.optJSONObject(0);
        if (c != null) for (Iterator<String> it = c.keys(); it.hasNext(); ) {
            JSONObject o = c.optJSONObject(it.next());
            if (o != null && o.has("continuation")) return o.optString("continuation");
        }
        return null;
    }

    void handle(JSONObject action, int mode) {
        if (action == null) return;
        if (moderation(action, mode == HISTORY)) return;
        JSONObject add = action.optJSONObject("addChatItemAction");
        JSONObject item = add == null ? null : add.optJSONObject("item");
        if (item == null) return;
        String type = item.keys().hasNext() ? item.keys().next() : "";
        JSONObject r = item.optJSONObject(type);
        if (r == null) return;
        String id = r.optString("id", "");
        if (!fresh(id) || mode == HISTORY) return;
        boolean old = stale(mode, r.optLong("timestampUsec", 0) / 1000);
        try {
            JSONObject who = who(r);
            webBadges(r, who);
            String text = runs(r.optJSONObject("message"));
            switch (type) {
                case "liveChatTextMessageRenderer":
                    if (!old) chat(who, id, text);
                    break;
                case "liveChatPaidMessageRenderer": {
                    String amount = simple(r.optJSONObject("purchaseAmountText"));
                    paid(who, id, "Super Chat", amount, coinsFor(eurOf(amount)), argb(r.optLong("headerBackgroundColor")), "", "💬", text);
                    break;
                }
                case "liveChatPaidStickerRenderer": {
                    String amount = simple(r.optJSONObject("purchaseAmountText"));
                    paid(who, id, "Super Sticker", amount, coinsFor(eurOf(amount)), argb(r.optLong("backgroundColor")), lastThumb(r.optJSONObject("sticker")), "🎨", "");
                    break;
                }
                case "liveChatMembershipItemRenderer": {
                    String head = runs(r.optJSONObject("headerPrimaryText"));   // only on milestones ("Miembro durante 6 meses")
                    if (!text.isEmpty()) chat(new JSONObject(who.toString()), id, text);
                    member(who, head.isEmpty() ? "Nuevo miembro" : cut(head, 40), 1);
                    break;
                }
                case "liveChatSponsorshipsGiftPurchaseAnnouncementRenderer": {
                    JSONObject h = r.optJSONObject("header");
                    h = h == null ? null : h.optJSONObject("liveChatSponsorshipsHeaderRenderer");
                    JSONObject w2 = h == null ? who : who(h);
                    String t = h == null ? "" : runs(h.optJSONObject("primaryText"));
                    Matcher m = Pattern.compile("(\\d+)").matcher(t);
                    member(w2, "Membresías regaladas", m.find() ? Integer.parseInt(m.group(1)) : 1);
                    break;
                }
                case "liveChatSponsorshipsGiftRedemptionAnnouncementRenderer":
                    if (old) break;
                    send(who.put("type", "join").put("member", true));
                    break;
                default:
                    break;
            }
        } catch (Exception e) {
            log("Mensaje no leído: " + e.getMessage());
        }
    }

    /** Moderators deleting a message, or removing / timing out a person: the games take it off the screen. */
    private boolean moderation(JSONObject a, boolean history) {
        JSONObject d = a.optJSONObject("markChatItemAsDeletedAction");
        if (d == null) d = a.optJSONObject("removeChatItemAction");
        if (d != null) { if (!history) removeMsg(d.optString("targetItemId")); return true; }
        d = a.optJSONObject("markChatItemsByAuthorAsDeletedAction");
        if (d == null) d = a.optJSONObject("removeChatItemByAuthorAction");
        // the web chat does not say whether this was a timeout, "hide user" or a ban: the person just leaves the games
        if (d != null) { if (!history) removeUser(d.optString("externalChannelId"), "?"); return true; }
        return false;
    }

    private void webBadges(JSONObject r, JSONObject who) throws Exception {
        JSONArray b = r.optJSONArray("authorBadges");
        boolean own = false, mod = false, mem = false;
        if (b != null) for (int i = 0; i < b.length(); i++) {
            JSONObject x = b.optJSONObject(i);
            x = x == null ? null : x.optJSONObject("liveChatAuthorBadgeRenderer");
            if (x == null) continue;
            JSONObject ic = x.optJSONObject("icon");
            String t = ic == null ? "" : ic.optString("iconType", "");
            if ("OWNER".equals(t)) own = true;
            else if ("MODERATOR".equals(t)) mod = true;
            else if (x.has("customThumbnail")) mem = true;
        }
        badges(who, mem, mod, own);
        if (own) hostOnce(who);
    }

    private static JSONObject who(JSONObject r) throws Exception {
        return person(r.optString("authorExternalChannelId", ""), simple(r.optJSONObject("authorName")), lastThumb(r.optJSONObject("authorPhoto")));
    }

    static String runs(JSONObject msg) {
        if (msg == null) return "";
        if (msg.has("simpleText")) return msg.optString("simpleText");
        JSONArray rs = msg.optJSONArray("runs");
        if (rs == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < rs.length(); i++) {
            JSONObject x = rs.optJSONObject(i);
            if (x == null) continue;
            if (x.has("text")) b.append(x.optString("text"));
            else if (x.has("emoji")) {
                JSONObject e = x.optJSONObject("emoji");
                boolean custom = e.optBoolean("isCustomEmoji", false);
                JSONArray sc = e.optJSONArray("shortcuts");
                b.append(custom && sc != null && sc.length() > 0 ? " " + sc.optString(0) + " " : e.optString("emojiId", ""));
            }
        }
        return b.toString();
    }

    private static String simple(JSONObject o) { return o == null ? "" : o.has("simpleText") ? o.optString("simpleText") : runs(o); }

    // ---------------------------------------------------------------- events (shared by both readers)

    private boolean fresh(String id) {
        if (id == null || id.isEmpty()) return true;
        synchronized (seen) {
            if (!seen.add(id)) return false;
            if (seen.size() > 3000) { Iterator<String> it = seen.iterator(); for (int i = 0; i < 1000; i++) { it.next(); it.remove(); } }
        }
        return true;
    }

    /** "yt":true lets the floating overlay (which has no bridge) know that comments stand in for taps. */
    private void chat(JSONObject who, String id, String text) throws Exception {
        send(who.put("type", "chat").put("text", text == null ? "" : text).put("id", id).put("yt", true));
    }

    /** Super Chat / Super Sticker: a gift worth ~10 points per euro. The amount goes to the log only, never to the screen. */
    private void paid(JSONObject who, String id, String kind, String amount, int coins, String color, String img, String emoji, String text) throws Exception {
        log(kind + " de " + who.optString("nick") + ": " + amount + " → " + coins + " puntos");
        if (text != null && !text.isEmpty()) chat(new JSONObject(who.toString()), id, text);
        who.put("type", "gift").put("gift", kind).put("label", kind).put("count", 1).put("coins", coins).put("emoji", emoji);
        if (color != null && !color.isEmpty()) who.put("color", color);
        if (img != null && !img.isEmpty()) who.put("img", img);
        send(who);
    }

    /** A new member, a milestone or gifted memberships: 50 points each (about a 5 € Super Chat). */
    private void member(JSONObject who, String label, int n) throws Exception {
        log(label + ": " + who.optString("nick") + (n > 1 ? " ×" + n : ""));
        send(who.put("type", "gift").put("gift", "Miembro").put("label", label).put("count", n).put("coins", 50).put("emoji", "🎖️").put("color", "#0f9d58"));
    }

    private void removeMsg(String id) {
        if (id == null || id.isEmpty()) return;
        try { send(new JSONObject().put("type", "remove").put("id", id)); } catch (Exception ignored) {}
        log("Un moderador borró un mensaje: se quita de la pantalla");
    }

    /** Removed or timed out: the person leaves the active set and loses pending cards. No lasting block in the app. */
    private void removeUser(String chan, String how) {
        if (chan == null || chan.isEmpty()) return;
        try { send(new JSONObject().put("type", "remove").put("user", chan)); } catch (Exception ignored) {}
        log("Un moderador retiró o silenció a un usuario (" + how + "): sale de la ronda actual");
    }

    /** Catch-up page after a reconnect: a plain comment older than 20 s is not replayed. Unknown time = replay. */
    static boolean stale(int mode, long ts) {
        return mode == CATCHUP && ts > 0 && System.currentTimeMillis() - ts > CATCHUP_CHAT_MS;
    }

    /** "2026-12-05T22:38:44.123Z" (the API's publishedAt, UTC) → ms; 0 when unreadable. Java 8 / minSdk 24 safe. */
    static long isoMs(String s) {
        try {
            Matcher m = Pattern.compile("(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d)").matcher(s == null ? "" : s);
            if (!m.find()) return 0;
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.parse(m.group(1)).getTime();
        } catch (Exception e) { return 0; }
    }

    private static void badges(JSONObject who, boolean member, boolean mod, boolean owner) throws Exception {
        if (member) who.put("member", true);
        if (mod) who.put("mod", true);
        if (owner) who.put("owner", true);
    }

    private void hostOnce(JSONObject who) {
        if (!hostSent) host(who.optString("user"), who.optString("nick"), who.optString("avatar"));
    }

    private void host(String user, String nick, String avatar) {
        hostSent = true;
        try { send(new JSONObject().put("type", "host").put("user", user).put("nick", nick).put("avatar", big(avatar))); } catch (Exception ignored) {}
    }

    static JSONObject person(String chan, String nick, String avatar) throws Exception {
        if (avatar == null) avatar = "";
        if (avatar.startsWith("//")) avatar = "https:" + avatar;
        if (!avatar.startsWith("https://")) avatar = "";
        String shown = nick == null ? "" : nick.startsWith("@") ? nick.substring(1) : nick;
        return new JSONObject().put("user", chan == null || chan.isEmpty() ? shown : chan)
                .put("nick", shown.isEmpty() ? "Fan" : shown).put("avatar", big(avatar));
    }

    /** YouTube sends 32–88 px profile pictures; the printer cards and close-ups need a sharp one. */
    static String big(String url) { return url == null ? "" : url.replaceFirst("=s\\d+(?=-|$)", "=s256"); }

    private static String lastThumb(JSONObject o) {
        if (o == null) return "";
        JSONArray th = o.optJSONArray("thumbnails");
        String url = "";
        if (th != null && th.length() > 0) url = th.optJSONObject(th.length() - 1).optString("url", "");
        else {   // API style: {"default":{url},"medium":{url},"high":{url}}
            for (String k : new String[]{"high", "medium", "default"}) { JSONObject t = o.optJSONObject(k); if (t != null) { url = t.optString("url", ""); break; } }
        }
        if (url.startsWith("//")) url = "https:" + url;
        return url.startsWith("https://") ? url : "";
    }

    static String argb(long c) { return c == 0 ? "" : String.format(Locale.ROOT, "#%06x", c & 0xffffff); }

    /** Super Chat colours by value, like YouTube's own tiers (used in API mode, where the colour is not sent). */
    static String colorFor(double eur) {
        return eur < 2 ? "#1e88e5" : eur < 5 ? "#00b8d4" : eur < 10 ? "#1de9b6" : eur < 20 ? "#ffca28" : eur < 50 ? "#f57c00" : eur < 100 ? "#e91e63" : "#e62117";
    }

    /** About 10 points per euro, never under 10: every Super Chat / Sticker, even the US$1 minimum, is at least a ⭐ card. */
    static int coinsFor(double eur) { return (int) Math.max(10, Math.round(eur * 10)); }

    // ---------------------------------------------------------------- Super Chat value (about 10 points per euro)

    /**
     * Euros per unit, keyed on the ISO 4217 code. Approximate rates (late 2026): they only decide the card size, so
     * being 10 % off does not matter; being 100× off would. Edit here if a currency drifts a lot (ARS, EGP…).
     * A currency that is NOT in this table is never guessed: it counts as the lowest tier (1 €, a ⭐ card) and the
     * log says so, so a cheap tip in an unknown currency can never print as a 💎 page.
     */
    static final Map<String, Double> EUR = new HashMap<>();
    /** Unambiguous symbols the web chat may show instead of the code (bare "$" is read as US dollars). */
    static final Map<String, String> SYM = new HashMap<>();
    static {
        Object[] t = {
            "EUR", 1.0, "USD", 0.92, "GBP", 1.17, "CHF", 1.05, "CAD", 0.67, "AUD", 0.60, "NZD", 0.55,
            // Spain's Spanish-speaking audience in the Americas
            "MXN", 0.05, "ARS", 0.0009, "COP", 0.00023, "CLP", 0.001, "PEN", 0.25, "UYU", 0.023, "PYG", 0.00012,
            "BOB", 0.13, "CRC", 0.0018, "DOP", 0.015, "GTQ", 0.12, "HNL", 0.037, "NIO", 0.025, "PAB", 0.92,
            "BRL", 0.17,
            // Arabic-speaking audience (Gulf first)
            "SAR", 0.25, "AED", 0.25, "QAR", 0.25, "KWD", 2.95, "BHD", 2.45, "OMR", 2.40, "JOD", 1.30,
            "EGP", 0.019, "MAD", 0.092, "TND", 0.30, "DZD", 0.0069, "IQD", 0.0007, "LBP", 0.00001,
            // others YouTube supports for Super Chat
            "TRY", 0.026, "ILS", 0.25, "JPY", 0.006, "INR", 0.011, "KRW", 0.00066, "TWD", 0.028, "HKD", 0.118,
            "SGD", 0.68, "PHP", 0.016, "IDR", 0.000057, "MYR", 0.20, "THB", 0.026, "VND", 0.000036,
            "PLN", 0.23, "SEK", 0.087, "NOK", 0.083, "DKK", 0.134, "CZK", 0.04, "HUF", 0.0025, "RON", 0.20,
            "BGN", 0.51, "RSD", 0.0085, "UAH", 0.022, "RUB", 0.01, "ZAR", 0.05, "NGN", 0.0006, "KES", 0.007,
            "PKR", 0.0033, "BDT", 0.0077, "LKR", 0.003, "GHS", 0.06, "BYN", 0.28, "KZT", 0.0018, "GEL", 0.34,
        };
        for (int i = 0; i < t.length; i += 2) EUR.put((String) t[i], (Double) t[i + 1]);
        String[] s = {
            "€", "EUR", "$", "USD", "US$", "USD", "£", "GBP", "¥", "JPY", "₹", "INR", "R$", "BRL", "CA$", "CAD",
            "A$", "AUD", "NZ$", "NZD", "MX$", "MXN", "HK$", "HKD", "NT$", "TWD", "₩", "KRW", "₱", "PHP", "₪", "ILS",
            "₺", "TRY", "₫", "VND", "₡", "CRC", "₲", "PYG", "RD$", "DOP", "S/", "PEN", "E£", "EGP", "ZŁ", "PLN",
            "KČ", "CZK", "฿", "THB", "₴", "UAH", "₽", "RUB",
        };
        for (int i = 0; i < s.length; i += 2) SYM.put(s[i], s[i + 1]);
    }

    /** EUR per unit for an ISO code or a symbol; -1 when unknown (never guessed). */
    static double rate(String cur) {
        if (cur == null) return -1;
        String c = cur.replace(' ', ' ').trim().toUpperCase(Locale.ROOT);
        Double r = EUR.get(c);
        if (r != null) return r;
        Matcher m = Pattern.compile("(?<![A-Z])([A-Z]{3})(?![A-Z])").matcher(c);   // "COP 5.000", "5,00 PEN"
        while (m.find()) { r = EUR.get(m.group(1)); if (r != null) return r; }
        String code = SYM.get(c.replace(" ", ""));
        r = code == null ? null : EUR.get(code);
        return r == null ? -1 : r;
    }

    /** Official mode: amount + ISO code. An unknown code counts as 1 € (the lowest tier), and the log says so. */
    double eur(double amount, String iso, String shown) {
        double r = rate(iso);
        if (r < 0) { log("Moneda sin tabla (" + iso + " " + shown + "): cuenta como 1 €"); return 1; }
        return amount * r;
    }

    /** Web mode: the shown text, e.g. "5,00 €", "US$5.00", "RD$100.00", "COP 5.000". Unknown currency = 1 €. */
    double eurOf(String amount) {
        if (amount == null) return 1;
        String a = amount.replace(' ', ' ').trim();
        Matcher m = Pattern.compile("(\\d[\\d.,\\s]*)").matcher(a);
        if (!m.find()) return 1;
        String num = m.group(1).replaceAll("\\s", "");
        String cur = a.replace(m.group(1), " ").trim();
        boolean mils = cur.toUpperCase(Locale.ROOT).matches(".*(KWD|BHD|OMR|JOD|TND|LYD|IQD).*");   // 3-decimal currencies
        // "1.234,56" / "1,234.56" / "5,00" / "5.00" / "5.000" (thousands, as in COP or CLP, but 5 in KWD)
        int lc = num.lastIndexOf(','), ld = num.lastIndexOf('.');
        if (lc > ld) num = (!mils && num.length() - lc == 4 && ld < 0) ? num.replace(",", "") : num.replace(".", "").replace(',', '.');
        else if (!mils && ld > lc && lc < 0 && num.length() - ld == 4) num = num.replace(".", "");
        else num = num.replace(",", "");
        double v;
        try { v = Double.parseDouble(num); } catch (Exception e) { return 1; }
        double r = rate(cur);
        if (r < 0) { log("Moneda sin tabla (" + amount + "): cuenta como 1 €"); return 1; }
        return v * r;
    }


    private static long parseLong(String s) { try { return s == null || s.isEmpty() ? -1 : Long.parseLong(s.trim()); } catch (Exception e) { return -1; } }

    // ---------------------------------------------------------------- HTTP

    private String get(String url) throws IOException {
        Request req = new Request.Builder().url(url).header("User-Agent", UA)
                .header("Accept-Language", "es-ES,es;q=0.9").header("Cookie", "SOCS=CAI; CONSENT=YES+").build();
        try (Response res = http.newCall(req).execute()) {
            if (res.code() >= 400) throw new IOException("YouTube respondió " + res.code());
            return res.body() == null ? "" : res.body().string();
        }
    }

    private String post(String url, String json) throws IOException {
        Request req = new Request.Builder().url(url).header("User-Agent", UA).header("Origin", "https://www.youtube.com")
                .header("Cookie", "SOCS=CAI; CONSENT=YES+").post(RequestBody.create(json, JSON)).build();
        try (Response res = http.newCall(req).execute()) {
            if (res.code() >= 400) throw new IOException("YouTube respondió " + res.code() + " al leer el chat");
            return res.body() == null ? "{}" : res.body().string();
        }
    }

    private static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; }
    }

    private static String find(String s, String re) {
        Matcher m = Pattern.compile(re).matcher(s);
        return m.find() ? m.group(1) : null;
    }

    private static String cut(String s, int n) { s = s == null ? "" : s.replace('\n', ' '); return s.length() > n ? s.substring(0, n) + "…" : s; }

    private void send(JSONObject o) { out.onEvent(o.toString()); }

    private void status(boolean ok, String text) {
        try { send(new JSONObject().put("type", "status").put("ok", ok).put("text", text)); } catch (Exception ignored) {}
    }

    private void log(String line) { out.onLog(line); }
}
