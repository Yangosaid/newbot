package com.busbattle.app;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Connects to a TikTok LIVE room and reports gifts and comments as the same JSON events the old Termux bridge sent.
 * It follows the protocol of the tiktok-live-connector library (v2.5): the room id comes from TikTok, the WebSocket
 * address is signed by Euler Stream, and the push frames are protobuf.
 */
public final class TikTokLive implements LiveSource {

    public interface Listener {
        /** A JSON event for the game: {type:'status'|'gift'|'chat', ...}. Called on a background thread. */
        void onEvent(String json);
        /** One line for the on-screen log. Called on a background thread. */
        void onLog(String line);
    }

    // Overridable so the connection can be tested against a local fake server.
    String webBase = "https://www.tiktok.com";
    String eulerBase = "https://api.eulerstream.com";
    int retrySeconds = 15;

    static final String UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 Edg/128.0.2739.79";
    private static final String SIGN_UA = "tiktok-live-connector/2.5.0 android";
    private static final String[] SESSION_COOKIES = {"sessionid", "sessionid_ss", "sid_tt", "sid_guard", "tt-target-idc"};

    private final String user, key;
    /* The host's own TikTok login (optional, kept only on the phone, sent only to TikTok). Not used by this connection (see
       useSession): WebTap opens TikTok's page with it. What it adds, counted in the host's lives of 28 to 30 Dec 2026: the
       guest connection brought 34,822 of 35,654 comments (98 in 100) and all 11 gifts; 832 comments came only by the page.
       (Until build 288 this comment said that a guest gets few comments: wrong.) */
    private final String sessionId, targetIdc;
    private volatile boolean useSession;
    private volatile int chats;
    private final Listener out;
    private final OkHttpClient http;
    private final Map<String, String> cookies = new LinkedHashMap<>();
    private final Map<String, long[]> streaks = new HashMap<>();   // key -> {count, time}
    private final SecureRandom rnd = new SecureRandom();
    private final String deviceId;
    private volatile boolean running;
    private volatile WebSocket ws;
    private volatile long lastMsg;
    private final Object nap = new Object();
    private volatile boolean up, napping;   // the live's socket is open; waiting for the next try after a failure
    private volatile long tryAt, napUntil;  // when the current (or last) try began; when that wait ends
    private volatile long openAt, lastLive; // when this socket opened; when the live itself last sent something (lastMsg: any frame)
    private volatile long tapAt;            // when the host's own reader (WebTap: TikTok's page with the host's login) last brought messages
    private volatile boolean tapTold;       // the status says that the reader is the one that brings the live
    int readMs = 20000;                     // it is reading the live if it brought something in this time (a test sets its own)
    /* Build 297: the guest connection can rest, and then only the host's own TikTok page (WebTap) reads the live: no look-up, no
       address signed by Euler Stream, no guest in the room. Why: in 24 of the 26 restricted lives since 29 Dec 2026 TikTok's
       notice came 6.0 to 9.8 minutes after the guest connection entered the room, and no live had been tried without it. That
       is no proof; such a live tells. With it off this class still reads the page's frames and says how the page is doing. */
    private volatile boolean guest = true;
    private volatile String page = "off";   // the host's page: off, load (being opened), open, shut, none (it shows no live), err (it did not load)
    private volatile long pageAt;           // when its socket last brought anything, a heartbeat too
    private volatile long frameAt;          // the same, but neither its opening counts nor what comes after the live ended
    private volatile long domAt;            // when its comment list last brought a comment (only when its socket is silent)
    private volatile boolean pageOver;      // TikTok said on that page that the live ended
    private volatile String pageRoom = "";  // the live it reads (the room number in its messages)
    private String roomSeen = ""; private int roomN;
    private volatile boolean pageOk;        // the last thing said about the page alone: it reads the live
    /** Something came from the page after it was silent: said at once, not at the next look (once a second). */
    private void pageBack() { if (!guest && !pageOk) synchronized (nap) { nap.notifyAll(); } }
    int pageMs = 50000;                     // an open channel without any frame for this long is dead (a test sets its own)
    /** Called when the page shows that the live ended (WebTap then looks for the next one more often). */
    volatile Runnable onPageOver;
    private Thread thread;
    private boolean seenGift;
    private final java.util.Set<String> unknown = java.util.Collections.synchronizedSet(new java.util.HashSet<>());

    public TikTokLive(String user, String key, Listener out) { this(user, key, "", "", out); }

    public TikTokLive(String user, String key, String sessionId, String targetIdc, Listener out) {
        this.sessionId = sessionId == null ? "" : sessionId.trim();
        this.targetIdc = targetIdc == null ? "" : targetIdc.trim();
        this.useSession = false;   // TikTok refuses a login on the signed guest socket ("illegal secret key"): WebTap reads with it instead
        this.user = normalize(user);
        this.key = key == null ? "" : key.trim();
        this.out = out;
        this.http = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS)
                .pingInterval(0, TimeUnit.SECONDS).build();
        StringBuilder d = new StringBuilder();
        for (int i = 0; i < 19; i++) d.append(rnd.nextInt(10));
        deviceId = d.toString();
    }

    static String normalize(String u) {
        u = u == null ? "" : u.trim();
        u = u.replace("https://www.tiktok.com/", "").replace("/live", "").replace("@", "");
        int q = u.indexOf('?');
        if (q >= 0) u = u.substring(0, q);
        return u.replace("/", "").trim();
    }

    /** The guest connection on or off, now or later; the host's own page is not touched. */
    void setGuest(boolean on) {
        if (guest == on) return;
        guest = on;
        if (!on) { WebSocket w = ws; if (w != null) w.cancel(); }
        synchronized (nap) { napUntil = 0; nap.notifyAll(); }
    }
    boolean guest() { return guest; }

    /** The host's own page is being opened (true) or is off (false). */
    void setPage(boolean on) { page = on ? "load" : "off"; pageAt = frameAt = domAt = tapAt = 0; pageOver = false; pageRoom = roomSeen = ""; synchronized (nap) { nap.notifyAll(); } }
    /** How the host's own page is doing (WebTap.Sink.page). */
    void page(String how) {
        if (page.equals("off")) return;
        if (how.equals("open")) { pageAt = System.currentTimeMillis(); pageOver = false; }
        else if (how.equals("none")) pageAt = 0;                                  // it was loaded again and shows no live
        else if (how.equals("load")) { if (!page.equals("open")) return; how = "shut"; }   // loaded again: its channel is gone until it opens
        page = how;
        synchronized (nap) { nap.notifyAll(); }
    }

    /** With the guest connection off, the live is the host's page; what it is doing, in one word. */
    private String pageCode(long now) {
        String p = page;
        if (p.equals("off")) return "off";
        if (p.equals("open") && now - pageAt < pageMs || now - frameAt < readMs || now - domAt < readMs) return "own";
        if (pageOver) return "ended";
        if (p.equals("err")) return "nonet";
        if (pageAt > 0) return "quiet";   // it read this live and went silent: WebTap loads the page again
        return p.equals("none") ? "nopage" : "page";
    }
    private static String pageText(String code, String user) {
        switch (code) {
            case "own": return "Conectado al directo de @" + user + " desde la página de tu cuenta";
            case "page": return "Abriendo la página de tu cuenta en TikTok";
            case "nopage": return "La página de TikTok no muestra ningún directo de @" + user;
            case "quiet": return "Sin conexión: la página de TikTok dejó de enviar datos";
            case "ended": return "Sin conexión: El directo ha terminado";
            case "nonet": return "Sin conexión: la página de TikTok no cargó";
            default: return "Sin conexión con TikTok (apagada en Ajustes)";
        }
    }
    /** As long as the guest connection is off: says each change of the page's state, and nothing else. */
    private void pageLoop() throws InterruptedException {
        String said = "";
        while (running && !guest) {
            String code = pageCode(System.currentTimeMillis());
            pageOk = code.equals("own");
            if (!code.equals(said)) { said = code; log("Solo tu página: " + pageText(code, user)); status(code.equals("own"), pageText(code, user), code); }
            synchronized (nap) { if (running && !guest) nap.wait(1000); }
        }
    }

    @Override public synchronized void start() {
        if (running) return;
        running = true;
        thread = new Thread(this::loop, "tiktok-live");
        thread.setDaemon(true);
        thread.start();
    }

    /** The phone's internet came back (or changed): stop waiting and connect again now. With dropDead, a socket that
        has been silent for a few seconds is closed first, because after a network change it is dead even if it looks open. */
    public void kick(boolean dropDead) {
        WebSocket w = ws;
        if (dropDead && w != null && System.currentTimeMillis() - lastMsg > 5000) { log("La red cambió: reconectando ya"); w.cancel(); }
        synchronized (nap) { napUntil = 0; nap.notifyAll(); }
    }

    /** What «Save and connect», pressed again with the same name and key, does to this connection. */
    enum Again { KEEP, KICK, RESTART }

    /** KEEP: it works, or is just being made. KICK: it waits after a failure, so try again (tryNow). RESTART: start over
        (silent, stuck, or open for a minute and more while the live itself sends nothing: it may be the room of a live that
        ended). Until build 288 every press, and every TikTok login, started over: on the host's phone that cut a working
        connection 17 times (12 logins, 5 presses), and twice TikTok then refused to say the room again ("captcha?"), so the
        live had no normal connection for 41 s (22 Dec 23:20) and 32 s (29 Dec 19:32). */
    Again again(long now) {
        if (!running) return Again.RESTART;
        if (!guest) return Again.KEEP;      // only the page reads: WebTap loads it again if it is silent
        if (napping) return Again.KICK;
        if (up) return now - lastMsg < 20000 && (now - openAt < 60000 || now - lastLive < 20000) ? Again.KEEP : Again.RESTART;
        return now - tryAt < 25000 ? Again.KEEP : Again.RESTART;
    }

    /** Ends the wait after a failure, but no sooner than 5 s after the last try began: TikTok refuses look-ups in a row. */
    void tryNow() { synchronized (nap) { napUntil = Math.min(napUntil, tryAt + 5000); nap.notifyAll(); } }

    @Override public synchronized void stop() {
        running = false;
        WebSocket w = ws;
        if (w != null) w.cancel();
        if (thread != null) thread.interrupt();
    }

    // ---------------------------------------------------------------- main loop

    private void loop() {
        int fails = 0;
        while (running) {
            String why, brief = null, code = "";
            up = false;
            if (!guest) { try { pageLoop(); } catch (InterruptedException e) { break; } fails = 0; tapTold = false; continue; }
            tryAt = System.currentTimeMillis();
            try {
                noLive("Buscando el directo de @" + user, "search");
                String roomId = roomId();
                if (!guest) continue;
                log("Sala " + roomId + ": pidiendo la conexión firmada");
                long t0 = System.currentTimeMillis();
                why = session(roomId);
                code = "drop";   // it was open: the live goes on without this connection for a moment
                // a live that was running and just dropped: come back at once so no comments are missed
                fails = System.currentTimeMillis() - t0 > 30000 ? -1 : 0;
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                why = e.getMessage() == null ? e.toString() : e.getMessage();
                code = codeOf(e, why);
                if (e instanceof NotFound) brief = ((NotFound) e).brief;
                fails++;
            }
            if (!running) break;
            if (!guest) { log("Conexión normal apagada"); continue; }
            if (why != null && why.contains("terminado")) { fails = Math.max(fails, 0); code = "ended"; }
            int wait = fails < 0 ? 1 : Math.min(60, retrySeconds * Math.max(1, fails));
            log(why + " · reintento en " + wait + " s");
            hint(why);
            noLive("Sin conexión: " + (brief != null ? brief : cut(why, 140)), code);
            try {
                synchronized (nap) {
                    napUntil = System.currentTimeMillis() + wait * 1000L;
                    napping = true;
                    for (long left; running && guest && (left = napUntil - System.currentTimeMillis()) > 0; ) nap.wait(left);
                }
            } catch (InterruptedException e) { break; } finally { napping = false; }
        }
    }

    /** This connection has no live now. The games are connected all the same when the host's own reader brings it, so the
        status says that. Until build 292 it said «Sin conexión» in red while comments and gifts were coming in: on 29 Dec 2026
        at 19:32 TikTok gave this connection no answer, and the reader was reading the live from 19:32:24 on. */
    private void noLive(String text, String code) {
        if (code.equals("ended") || code.equals("offline")) tapAt = 0;
        if (System.currentTimeMillis() - tapAt >= readMs) { tapTold = false; status(false, text, code); return; }
        if (tapTold) return;
        tapTold = true;
        log("El directo llega por el lector web (tu sesión); la conexión normal sigue intentándolo");
        status(true, "Conectado al directo de @" + user + " con tu sesión (lector web)", "reader");
    }

    /** What went wrong, in one word, for pages that explain it in their own language (the math page); "" when it is none of
        these. The text of the status line stays as it is: the other pages show it. */
    private static String codeOf(Exception e, String why) {
        if (e instanceof NotFound) return "nouser";
        if (e instanceof Offline) return "offline";
        if (why.matches("(?is).*(\\b429\\b|limit|too many).*")) return "busy";
        if (!why.startsWith("No se encontró la sala")) return "";
        // no look-up got out of the phone: no internet (Android also cuts it while the app is off screen); else TikTok
        // answered without the live's data, as it does now and then ("¿captcha?", an empty answer)
        String net = "(Unable to resolve host|Failed to connect|timeout|connect timed out|Network is unreachable|Software caused)";
        return why.matches("(?is).*web: " + net + ".*api: " + net + ".*") ? "nonet" : "noanswer";
    }

    private volatile boolean toldNoUser;   // the explanation is written once, not at every retry

    private void hint(String why) {
        if (why.contains("(user_not_found)")) {
            if (!toldNoUser) log("» TikTok responde que esta cuenta no existe. Abre TikTok: ¿hay un mensaje de cuenta suspendida o sin acceso a LIVE? ¿Cambiaste el nombre de usuario?");
            toldNoUser = true;
            return;
        }
        if (why.matches("(?is).*(429|limit|too many).*"))
            log("» Euler Stream limitó las conexiones gratuitas. Crea una clave gratis en eulerstream.com y ponla en Conexión.");
        else if (why.matches("(?is).*(no está en directo|offline|room id).*"))
            log("» Comprueba que el directo ya ha empezado y que el usuario @" + user + " es correcto.");
    }

    // ---------------------------------------------------------------- room id

    /** The host's own name and profile photo, for the games' big screen. */
    private void host(JSONObject u) {
        if (u == null) return;
        String av = u.optString("avatarLarger", u.optString("avatarMedium", u.optString("avatarThumb", "")));
        if (!av.startsWith("https://") && !av.startsWith("http://")) av = "";
        try { out.onEvent(new JSONObject().put("type", "host").put("user", u.optString("uniqueId", user)).put("nick", u.optString("nickname", user)).put("avatar", av).toString()); } catch (Exception ignored) {}
    }

    private String roomId() throws Exception {
        List<String> errs = new ArrayList<>();
        boolean noUser = false;
        try {
            String html = get(webBase + "/@" + enc(user) + "/live", "text/html,application/json,application/protobuf");
            Matcher m = Pattern.compile("<script id=\"SIGI_STATE\" type=\"application/json\">(.*?)</script>", Pattern.DOTALL).matcher(html);
            if (!m.find()) throw new IOException("TikTok no devolvió los datos de la página (¿captcha?)" + titleOf(html));
            JSONObject info = new JSONObject(m.group(1)).optJSONObject("LiveRoom");
            info = info == null ? null : info.optJSONObject("liveRoomUserInfo");
            if (info == null) throw new IOException("página sin LiveRoom");
            JSONObject lr = info.optJSONObject("liveRoom");
            if (lr != null && lr.optInt("status", 0) == 4) throw new Offline();
            String id = info.optJSONObject("user") == null ? "" : info.optJSONObject("user").optString("roomId", "");
            if (id.isEmpty() || id.equals("0")) throw new IOException("página sin roomId");
            host(info.optJSONObject("user"));
            return id;
        } catch (Offline e) { throw e; } catch (Exception e) { errs.add("web: " + e.getMessage()); }

        try {
            Map<String, String> q = webParams();
            q.put("uniqueId", user);
            q.put("sourceType", "54");
            String b = get(webBase + "/api-live/user/room/?" + query(q), "application/json");
            if (b.trim().isEmpty()) throw new IOException("respuesta vacía");
            JSONObject j = new JSONObject(b);
            if (j.optInt("statusCode", 0) != 0) {
                noUser = j.optInt("statusCode") == 19881007 || "user_not_found".equals(j.optString("message"));
                throw new IOException("API " + j.optInt("statusCode") + " " + j.optString("message"));
            }
            JSONObject data = j.optJSONObject("data");
            JSONObject lr = data == null ? null : data.optJSONObject("liveRoom");
            if (lr != null && lr.optInt("status", 0) == 4) throw new Offline();
            String id = data == null || data.optJSONObject("user") == null ? "" : data.optJSONObject("user").optString("roomId", "");
            if (id.isEmpty() || id.equals("0")) throw new IOException("API sin roomId");
            host(data.optJSONObject("user"));
            return id;
        } catch (Offline e) { throw e; } catch (Exception e) { errs.add("api: " + e.getMessage()); }

        try {
            Request.Builder r = new Request.Builder().url(eulerBase + "/webcast/anchors/" + enc(user) + "/room_id" + keyQuery("?"))
                    .header("Accept", "application/json").header("User-Agent", SIGN_UA);
            if (!key.isEmpty()) r.header("x-api-key", key);
            try (Response res = http.newCall(r.build()).execute()) {
                String body = res.body() == null ? "" : res.body().string();
                JSONObject j = body.startsWith("{") ? new JSONObject(body) : new JSONObject();
                int code = j.optInt("code", res.code());
                if (code == 401 || code == 402 || code == 403) throw new IOException("Euler sin permiso (" + code + ")");
                if (res.code() == 429 || code == 429) throw new IOException("Euler 429: demasiadas conexiones");
                if (j.has("is_live") && !j.optBoolean("is_live")) throw new Offline();
                String id = j.optString("room_id", "");
                if (id.isEmpty() || id.equals("0")) throw new IOException("Euler sin room_id " + cut(j.optString("message"), 80));
                return id;
            }
        } catch (Offline e) { throw e; } catch (Exception e) { errs.add("euler: " + e.getMessage()); }

        if (noUser) throw new NotFound(user, String.join(" | ", errs));
        throw new IOException("No se encontró la sala de @" + user + " (" + String.join(" | ", errs) + ")");
    }

    /** The title and the size of a page that came without the live's data: TikTok's check, its home page or "account not found" look the same otherwise. */
    private static String titleOf(String html) {
        Matcher t = Pattern.compile("(?is)<title[^>]*>(.*?)</title>").matcher(html);
        String s = t.find() ? t.group(1).replaceAll("\\s+", " ").trim() : "";
        return (s.isEmpty() ? "" : " «" + cut(s, 50) + "»") + " [" + html.length() + " B]";
    }

    /** TikTok says it has no such account (19881007, "user_not_found"). It said so in none of the 55 lives recorded since
        21 Dec 2026; on 1 Jan 2027 it did at 03:46, under 3 h after a live of the same account had been read as usual, and
        still at 09:34: the host had changed the username and the app still had the old one. It can also mean a banned account, one
        without LIVE, or a live that TikTok shows only in its own app (others reported that in May 2026: TikTok-Live-Connector
        #323). Nothing the app can repair, so it says what it is. */
    static final class NotFound extends IOException {
        final String brief;
        NotFound(String user, String tried) {
            super("TikTok no encuentra la cuenta @" + user + " (user_not_found) (" + tried + ")");
            brief = "TikTok no encuentra la cuenta @" + user + " (user_not_found)";
        }
    }

    static final class Offline extends IOException {
        Offline() { super("El usuario no está en directo ahora"); }
    }

    // ---------------------------------------------------------------- one connected session

    /** Runs one connection until it closes; returns why it closed. */
    private String session(String roomId) throws Exception {
        Map<String, String> q = new LinkedHashMap<>();
        q.put("client", "ttlive-node");
        q.put("user_agent", UA);
        q.put("client_enter", "true");
        q.put("platform", "web");
        if (!key.isEmpty()) q.put("apiKey", key);
        Request.Builder rb = new Request.Builder().url(eulerBase + "/webcast/rooms/" + enc(roomId) + "/connect?" + query(q))
                .header("Accept", "application/protobuf,application/json").header("User-Agent", SIGN_UA);
        if (!key.isEmpty()) rb.header("x-api-key", key);

        Fetch first;
        String room = roomId;
        try (Response res = http.newCall(rb.build()).execute()) {
            byte[] body = res.body() == null ? new byte[0] : res.body().bytes();
            if (res.code() == 429) throw new IOException("Euler 429: demasiadas conexiones, inténtalo luego " + cut(jsonMessage(body), 120));
            if (res.code() == 402) throw new IOException("Euler 402: función de pago " + cut(jsonMessage(body), 120));
            if (res.code() != 200) throw new IOException("Euler respondió " + res.code() + " " + cut(new String(body, StandardCharsets.UTF_8), 160));
            String c = res.header("x-set-tt-cookie");
            if (c == null || c.isEmpty()) throw new IOException("Euler no devolvió cookies " + cut(String.valueOf(res.header("handshake-msg")), 100));
            cookie(c);
            String rid = res.header("x-room-id");
            if (rid != null && !rid.isEmpty()) room = rid;
            first = Fetch.parse(body);   // processInitialData=false: its messages (gifts sent before we joined) are skipped
        }
        if (first.cursor.isEmpty()) throw new IOException("Euler: respuesta sin cursor");
        if (first.pushServer.isEmpty()) throw new IOException("Euler: respuesta sin servidor");

        Map<String, String> p = wsParams();
        p.put("compress", "gzip");
        p.put("room_id", room);
        p.put("internal_ext", first.internalExt);
        p.put("cursor", first.cursor);
        for (Map.Entry<String, String> e : first.routeParams.entrySet()) if (!e.getValue().isEmpty()) p.put(e.getKey(), e.getValue());
        String url = first.pushServer + (first.pushServer.contains("?") ? "&" : "?") + query(p) + "&version_code=270000";

        final String roomFinal = room;
        final CountDownLatch closed = new CountDownLatch(1);
        final CountDownLatch opened = new CountDownLatch(1);
        final String[] why = {"Conexión cerrada"};
        final ScheduledExecutorService hb = Executors.newSingleThreadScheduledExecutor();
        final long[] seq = {1};

        String jar = anonymousCookies();
        final boolean authed = useSession;
        if (authed) {
            jar += (jar.isEmpty() ? "" : "; ") + "sessionid=" + sessionId + "; sessionid_ss=" + sessionId + "; sid_tt=" + sessionId
                    + (targetIdc.isEmpty() ? "" : "; tt-target-idc=" + targetIdc);
            log("Entrando con tu sesión de TikTok (para leer todos los comentarios)");
        }
        final long openedAt = System.currentTimeMillis();
        lastMsg = openedAt;
        if (!guest) throw new IOException("Conexión normal apagada");
        Request wr = new Request.Builder().url(toHttp(url)).header("User-Agent", UA).header("Cookie", jar).build();
        ws = http.newWebSocket(wr, new WebSocketListener() {
            @Override public void onOpen(WebSocket w, Response r) {
                opened.countDown();
                if (!guest) { w.cancel(); return; }
                byte[] enter = new Proto.Writer().varint(1, Long.parseLong(roomFinal)).string(2, "").string(3, "").varint(4, 12)
                        .string(5, "audience").string(6, "").varint(7, 0).varint(8, uniq()).string(9, "0").toBytes();
                w.send(ByteString.of(frame(0, "im_enter_room", enter)));
                hb.scheduleAtFixedRate(() -> {
                    // a socket that stopped bringing anything is dead (lost network): close it and connect again
                    if (System.currentTimeMillis() - lastMsg > 60000) { why[0] = "Sin datos de TikTok en 60 s"; w.cancel(); closed.countDown(); return; }
                    byte[] beat = new Proto.Writer().varint(1, Long.parseLong(roomFinal)).varint(2, seq[0]++).toBytes();
                    w.send(ByteString.of(frame(0, "hb", beat)));
                }, 10, 10, TimeUnit.SECONDS);
                openAt = System.currentTimeMillis();
                up = true;
                tapTold = false;
                log("Conectado a la sala " + roomFinal);
                status(true, "Conectado al directo de @" + user, "live");
                toldNoUser = false;
            }
            @Override public void onMessage(WebSocket w, ByteString bytes) {
                lastMsg = System.currentTimeMillis();
                try { onFrame(w, bytes.toByteArray(), why); } catch (Exception e) { log("Mensaje no leído: " + e.getMessage()); }
            }
            @Override public void onClosing(WebSocket w, int code, String reason) { w.close(1000, null); }
            @Override public void onClosed(WebSocket w, int code, String reason) {
                if (why[0].equals("Conexión cerrada")) why[0] = "TikTok cerró la conexión (" + code + (reason.isEmpty() ? "" : " " + reason) + ")";
                closed.countDown();
            }
            @Override public void onFailure(WebSocket w, Throwable t, Response r) {
                String hm = r == null ? null : r.header("handshake-msg");
                why[0] = "WebSocket: " + (hm != null ? hm : r != null ? "HTTP " + r.code() : String.valueOf(t.getMessage()));
                opened.countDown();
                closed.countDown();
            }
        });
        try {
            if (!opened.await(20, TimeUnit.SECONDS)) { ws.cancel(); throw new IOException("Tiempo agotado al abrir el WebSocket"); }
            closed.await();
        } finally {
            // the login did not work (TikTok refused or dropped it at once): carry on as a guest rather than stay offline
            if (authed && running && System.currentTimeMillis() - openedAt < 15000) {
                useSession = false;
                log("TikTok no aceptó la sesión en esta conexión: sigo como invitado. Vuelve a iniciar sesión si persiste.");
            }
            hb.shutdownNow();
            up = false;
            WebSocket w = ws;
            ws = null;
            if (w != null) w.cancel();
        }
        return why[0];
    }

    private void onFrame(WebSocket w, byte[] data, String[] why) throws IOException {
        String encoding = "", type = "";
        long logId = 0;
        byte[] payload = null;
        Proto.Reader r = new Proto.Reader(data);
        while (r.next()) {
            if (r.field == 2 && r.wire == 0) logId = r.varint();
            else if (r.field == 6 && r.wire == 2) encoding = r.string();
            else if (r.field == 7 && r.wire == 2) type = r.string();
            else if (r.field == 8 && r.wire == 2) payload = r.bytes();
            else r.skip();
        }
        if (!"pb".equals(encoding) || payload == null || payload.length == 0) return;
        if (payload.length > 2 && (payload[0] & 0xff) == 31 && (payload[1] & 0xff) == 139 && payload[2] == 8) payload = gunzip(payload);
        if ("im_enter_room_resp".equals(type)) log("TikTok confirmó la entrada a la sala");
        Fetch f = Fetch.parse(payload);
        if (!f.messages.isEmpty()) lastLive = System.currentTimeMillis();
        if (f.needAck && logId != 0 && !f.internalExt.isEmpty())
            w.send(ByteString.of(frame(logId, "ack", f.internalExt.getBytes(StandardCharsets.UTF_8))));
        dispatch(f, w, why);
    }

    /** A frame copied from TikTok's own web page (see WebTap): same format, read the same way, no reply sent. */
    public void feedFrame(byte[] data) {
        try {
            pageAt = System.currentTimeMillis();
            if (!pageOver) frameAt = pageAt;
            String encoding = "";
            byte[] payload = null;
            Proto.Reader r = new Proto.Reader(data);
            while (r.next()) {
                if (r.field == 6 && r.wire == 2) encoding = r.string();
                else if (r.field == 8 && r.wire == 2) payload = r.bytes();
                else r.skip();
            }
            if (!"pb".equals(encoding) || payload == null || payload.length == 0) return;
            if (payload.length > 2 && (payload[0] & 0xff) == 31 && (payload[1] & 0xff) == 139 && payload[2] == 8) payload = gunzip(payload);
            Fetch f = Fetch.parse(payload);
            if (!f.messages.isEmpty()) pageRoom(f);
            dispatch(f, null, null);
            if (f.messages.isEmpty() || !running || pageOver) return;
            tapAt = System.currentTimeMillis();
            pageBack();
            if (guest && !up && !tapTold) noLive("", "");
        } catch (Exception e) { log("Lector web: mensaje no leído: " + e.getMessage()); }
    }

    /** The number of the room a message was sent in: field 3 of its common header (checked on the 88 messages whose bytes the
        records of real lives kept: always the number of that live). */
    private static String roomOf(byte[] body) {
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field != 1 || r.wire != 2) { r.skip(); continue; }
            Proto.Reader c = new Proto.Reader(r.bytes());
            while (c.next()) { if (c.field == 3 && c.wire == 0) return Long.toUnsignedString(c.varint()); c.skip(); }
            return "";
        }
        return "";
    }
    /** Which live the host's page reads, written once for each (the game keeps one record per live). Three frames must agree. */
    private void pageRoom(Fetch f) {
        String id = "";
        for (Object[] m : f.messages) { try { id = roomOf((byte[]) m[1]); } catch (Exception ignored) {} if (id.length() > 9) break; }
        if (id.length() < 10 || id.equals(pageRoom)) { roomN = 0; return; }
        if (!id.equals(roomSeen)) { roomSeen = id; roomN = 0; }
        if (++roomN < 3) return;
        pageRoom = id;
        pageOver = false;
        log("Tu página lee la sala " + id);
    }

    /** A comment read from the chat list of TikTok's web page (only when its socket frames cannot be read).
        The page draws its list again after a reload or a lost connection, old comments included (28 Dec, 22:10: 11 answers
        sent half a minute earlier came again, each under the display name, so each person became a second player). So a comment
        a connection already brought (same name and text in the last 5 min) is not sent again, and the display name is
        matched to the id that person has on the connections (two people with the same display name: the one seen last). */
    public void webChat(String nick, String text) {
        String t = text == null ? "" : text.trim().replaceAll("\\s+", " "), user;
        synchronized (this) {
            long now = screenClock();
            String k = nick + "\n" + t;
            Long at = recentChats.get(k);
            if (at != null && now - at < 300000) { chatDomDup++; return; }
            recentChats.put(k, now);
            domAt = System.currentTimeMillis();
            pageBack();
            chatDom++;
            String u = nickUser.get(nick);
            user = u != null ? u : nick;
        }
        try { out.onEvent(new JSONObject().put("type", "chat").put("user", user).put("nick", nick).put("text", t).put("dom", true).toString()); } catch (Exception ignored) {}
    }

    /* The 5 min above leave out the time the app was off screen. On 29 Dec (20:25) the app left the screen 4 s after
       TikTok's notice and came back 12 min later; TikTok's page then drew the 9 comments it had received in the seconds
       before, and as the 5 min had passed they went to the game a second time. MainActivity says when the app leaves the
       screen and comes back; "wall" is the clock (a test sets its own) */
    static java.util.function.LongSupplier wall = System::currentTimeMillis;
    private static long awayMs, awaySince;
    static synchronized void away(boolean on) {
        long t = wall.getAsLong();
        if (on) { if (awaySince == 0) awaySince = t; }
        else if (awaySince > 0) { awayMs += Math.max(0, t - awaySince); awaySince = 0; }
    }
    /** Milliseconds on a clock that stands still while the app is off screen. */
    static synchronized long screenClock() {
        long t = wall.getAsLong();
        return t - awayMs - (awaySince > 0 ? Math.max(0, t - awaySince) : 0);
    }

    // what the connections brought, for the page's list above: each comment (name and text → when, on screenClock) and
    // each display name's id
    private final Map<String, Long> recentChats = new LinkedHashMap<String, Long>(512, .75f, false) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 4000; }
    };
    private final Map<String, String> nickUser = new LinkedHashMap<String, String>(512, .75f, false) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, String> e) { return size() > 6000; }
    };

    // the same message can arrive from the guest connection and from the web page: each id is handled once.
    // The value says which connection brought it (1: the guest connection, 2: the web page of the reader, 3: both)
    private final Map<Long, Integer> seenIds = new LinkedHashMap<Long, Integer>(512, .75f, false) {
        @Override protected boolean removeEldestEntry(Map.Entry<Long, Integer> e) { return size() > 6000; }
    };
    /* what each connection adds (measurement only, nothing is read differently): comments, gifts and tap messages since
       the start, brought only by the guest connection, only by the web reader (the host's login), by both; and comments
       read from the page's list. Written in the log after 2 min and then every 5 min; TikTok's notice says which
       connection brought it. In the live of 28 Dec 21:33 the notice came only by the web reader */
    private final int[] cGuest = new int[3], cWeb = new int[3], cBoth = new int[3];
    private int chatDom, chatDomDup, srcReports;
    private long srcAt;
    private static int kindOf(String method) {
        return "WebcastChatMessage".equals(method) ? 0 : "WebcastGiftMessage".equals(method) ? 1 : "WebcastLikeMessage".equals(method) ? 2 : -1;
    }
    private String bySource(int k) { return cBoth[k] + " por las dos · " + cGuest[k] + " solo por la conexión normal · " + cWeb[k] + " solo por el lector web"; }
    private static String srcName(int src) { return src == 1 ? "la conexión normal" : "el lector web (tu sesión)"; }
    private static boolean tracked(String method) { return "WebcastPerceptionMessage".equals(method) || "WebcastOecLiveManagerMessage".equals(method); }
    private static String trackedName(String method) { return "WebcastPerceptionMessage".equals(method) ? "El aviso de TikTok" : method; }
    private void reportSources(long now) {
        if (srcAt == 0) srcAt = now;
        int any = chatDom + chatDomDup;
        for (int k = 0; k < 3; k++) any += cGuest[k] + cWeb[k] + cBoth[k];
        if (now - srcAt < (srcReports == 0 ? 120000 : 300000) || any == 0) return;
        srcAt = now;
        srcReports++;
        log("Comentarios por conexión (desde el inicio): " + bySource(0)
            + (chatDom + chatDomDup > 0 ? " · " + chatDom + " de la lista de la página (" + chatDomDup + " repetidos no enviados)" : ""));
        if (cGuest[1] + cWeb[1] + cBoth[1] > 0) log("Regalos por conexión (desde el inicio, mensajes): " + bySource(1));
        if (cGuest[2] + cWeb[2] + cBoth[2] > 0) log("Toques por conexión (desde el inicio, mensajes): " + bySource(2));
    }

    /** id of the message being handled (0 if unknown): passed to the game so it never counts one gift twice, even across restarts */
    private long curId = 0;

    private synchronized void dispatch(Fetch f, WebSocket w, String[] why) {
        int src = w != null ? 1 : 2;
        for (Object[] m : f.messages) {
            String method = (String) m[0];
            byte[] body = (byte[]) m[1];
            long id = (Long) m[2];
            int kind = kindOf(method);
            if (id != 0) {
                Integer had = seenIds.get(id);
                if (had != null) {
                    if ((had & src) == 0) {   // the same message, now by the other connection too
                        seenIds.put(id, had | src);
                        if (kind >= 0) { if (src == 2) cGuest[kind]--; else cWeb[kind]--; cBoth[kind]++; }
                        if (tracked(method)) log(trackedName(method) + " llegó también por " + srcName(src));
                    }
                    continue;
                }
                seenIds.put(id, src);
            }
            if (kind >= 0) { if (src == 1) cGuest[kind]++; else cWeb[kind]++; }
            if (tracked(method)) log(trackedName(method) + " llegó por " + srcName(src));
            curId = id;
            try {
                if ("WebcastGiftMessage".equals(method)) onGift(body);
                else if ("WebcastPerceptionMessage".equals(method)) onWarning(body);
                else if ("WebcastChatMessage".equals(method)) onChat(body);
                else if ("WebcastLikeMessage".equals(method)) onLike(body);
                else if ("WebcastMemberMessage".equals(method)) onMember(body);
                else if ("WebcastSocialMessage".equals(method)) onSocial(body);
                else if ("WebcastRoomUserSeqMessage".equals(method)) onViewers(body);
                else if ("WebcastControlMessage".equals(method)) {
                    Proto.Reader c = new Proto.Reader(body);
                    long action = 0;
                    while (c.next()) { if (c.field == 2 && c.wire == 0) action = c.varint(); else c.skip(); }
                    if (action > 0) log("Control del directo: " + (action == 1 ? "en pausa" : action == 2 ? "sigue tras la pausa" : action == 3 ? "terminado" : action == 4 ? "suspendido por TikTok" : "acción " + action) + " (por " + srcName(src) + ")");
                    if ((action == 3 || action == 4) && w != null) { why[0] = "El directo ha terminado"; w.close(1000, null); }
                    else if (action == 3 || action == 4) {
                        pageOver = true;
                        tapAt = pageAt = frameAt = domAt = 0;
                        page = "load";
                        Runnable r = onPageOver;
                        if (r != null) r.run();
                    }
                }
                else if (HOST_NOTES.contains(method)) onHostNote(method, body);
                else if (unknown.add(method)) log("Tipo de mensaje no usado: " + method + " (" + body.length + " B)");
            } catch (Exception e) { log(method + " no leído: " + e.getMessage()); }
            curId = 0;
        }
        reportSources(System.currentTimeMillis());
    }

    /** A notice TikTok sends to the room (seen just before several lives ended): its readable text is shown to the
        host and kept in the stats, so we finally know what it says. */
    private void onWarning(byte[] body) {
        StringBuilder all = new StringBuilder();
        java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
        collectText(body, seen, 0);
        for (String t : seen) { if (all.length() > 0) all.append(" · "); all.append(t); }
        String text = cut(all.toString(), 2000);
        log("⚠️ Aviso de TikTok: " + (text.isEmpty() ? "(sin texto legible, " + body.length + " B)" : text));
        /* the message's own bytes too (1328 B in the lives so far): its numbers may say what its words do not, such as how
           long the restriction lasts. They only go to the live's record on this phone */
        try { out.onEvent(new JSONObject().put("type", "warn").put("text", text).put("hex", body.length <= 4000 ? hex(body) : "").toString()); } catch (Exception ignored) {}
    }

    /* Messages TikTok sends only to the host's own session (so they come by the reader): their readable words go in the
       log, never on screen, so the record shows what TikTok's own tools said about the live (its AI summary, the LIVE
       Center status bar, the real-time performance page, the live manager). They are only read: nothing is sent back.
       30 Dec: the 65 B live-manager message came 0-4 s before every restriction notice, also on 21, 22 and 24 Dec, when
       the app logged the notice (1328 B) only as an unused type; its bytes are kept too when it is that small. */
    private static final java.util.Set<String> HOST_NOTES = new java.util.HashSet<>(java.util.Arrays.asList(
        "WebcastAISummaryMessage", "WebcastLiveCenterStatusBarMessage", "WebcastRealTimePerformancePageMessage",
        "WebcastOecLiveManagerMessage"));
    private final java.util.Map<String, Long> noteAt = new java.util.HashMap<>();

    private void onHostNote(String method, byte[] body) {
        long now = System.currentTimeMillis();
        Long at = noteAt.get(method);
        if (at != null && now - at < 120000) return;   // at most one line per kind every 2 minutes
        noteAt.put(method, now);
        java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
        collectText(body, seen, 0);
        StringBuilder all = new StringBuilder();
        for (String t : seen) { if (all.length() > 0) all.append(" · "); all.append(t); }
        String name = method.replace("Webcast", "").replace("Message", ""), text = cut(all.toString(), 1500);
        log("Mensaje para el anfitrión " + name + " (" + body.length + " B)" + (text.isEmpty() ? ", sin texto legible" : ": " + cut(text, 160)));
        // the whole text (and the bytes of a small one) go to the stats record, which keeps more than a log line
        try { out.onEvent(new JSONObject().put("type", "note").put("m", name).put("text", text).put("hex", body.length <= 160 ? hex(body) : "").toString()); }
        catch (Exception ignored) {}
    }

    private static String hex(byte[] body) {
        StringBuilder h = new StringBuilder(body.length * 2);
        for (byte b : body) h.append(Character.forDigit(b >> 4 & 15, 16)).append(Character.forDigit(b & 15, 16));
        return h.toString();
    }

    /** Readable strings inside a protobuf message, looking into nested messages too. */
    private static void collectText(byte[] b, java.util.Set<String> out, int depth) {
        if (depth > 6 || out.size() > 40) return;
        try {
            Proto.Reader r = new Proto.Reader(b);
            while (r.next()) {
                if (r.wire != 2) { r.skip(); continue; }
                byte[] v = r.bytes();
                String s = new String(v, StandardCharsets.UTF_8);
                boolean text = s.length() >= 3 && !s.contains("\uFFFD") && s.codePoints().allMatch(c -> c >= 32 || c == 10);
                if (text && s.matches("(?s).*\\p{L}.*") && !s.startsWith("http") && !s.matches("[0-9a-f\\-]{16,}")) out.add(s.trim());
                else collectText(v, out, depth + 1);
            }
        } catch (Exception ignored) {}
    }

    // ---------------------------------------------------------------- gifts and comments

    void onGift(byte[] body) {
        long giftId = 0, groupId = 0;
        int repeat = 0, repeatEnd = 0;
        Who who = null;
        boolean hasGift = false;
        String name = "", img = "";
        int type = 0, diamonds = 0;
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field == 2 && r.wire == 0) giftId = r.varint();
            else if (r.field == 5 && r.wire == 0) repeat = (int) r.varint();
            else if (r.field == 7 && r.wire == 2) who = Who.parse(r.bytes());
            else if (r.field == 9 && r.wire == 0) repeatEnd = (int) r.varint();
            else if (r.field == 11 && r.wire == 0) groupId = r.varint();
            else if (r.field == 15 && r.wire == 2) {
                hasGift = true;
                Proto.Reader g = new Proto.Reader(r.bytes());
                while (g.next()) {
                    if (g.field == 11 && g.wire == 0) type = (int) g.varint();
                    else if (g.field == 12 && g.wire == 0) diamonds = (int) g.varint();
                    else if (g.field == 16 && g.wire == 2) name = g.string();
                    else if (g.field == 1 && g.wire == 2 && img.isEmpty()) img = Who.firstUrl(g.bytes());
                    else g.skip();
                }
            } else r.skip();
        }
        if (name.isEmpty() && giftId == 0) return;
        if (who == null) who = new Who();
        if (name.isEmpty()) name = "gift " + giftId;
        int count = Math.max(1, repeat);
        boolean end = repeatEnd > 0;
        int coins = Math.max(1, diamonds);
        if (!seenGift) { seenGift = true; log("Primer regalo recibido: " + name); }

        // Streak gifts arrive as running totals (1, 2, 3 ... then a final event repeating the last total).
        // Forward only the increase each time, so buses appear while the streak is still going.
        int delta;
        String sk = null;
        if (hasGift && type != 1) delta = count;
        else {
            long now = System.currentTimeMillis();
            synchronized (streaks) {
                Iterator<Map.Entry<String, long[]>> it = streaks.entrySet().iterator();
                while (it.hasNext()) if (now - it.next().getValue()[1] > 30000) it.remove();
                String k = (who.user.isEmpty() ? who.nick : who.user) + "|" + (giftId != 0 ? String.valueOf(giftId) : name) + "|" + groupId;
                sk = k;
                long[] prev = streaks.get(k);
                int last = prev != null && now - prev[1] < 20000 ? (int) prev[0] : 0;
                if (count > last) delta = count - last;
                else if (count < last || (!hasGift && !end)) delta = count;
                else delta = 0;
                if (end) streaks.remove(k); else streaks.put(k, new long[]{count, now});
            }
        }
        if (delta <= 0) {
            /* the streak's last message repeats the total: no new gifts, but the game learns the streak is over */
            if (end && sk != null) try { out.onEvent(new JSONObject().put("type", "giftend").put("streak", sk).put("user", who.user).put("nick", who.nick).toString()); } catch (Exception ignored) {}
            return;
        }
        try {
            JSONObject o = who.json().put("type", "gift").put("gift", name).put("count", delta).put("coins", coins)
                    .put("giftId", String.valueOf(giftId)).put("img", img.startsWith("https://") ? img : "");
            if (curId != 0) o.put("id", String.valueOf(curId));
            if (sk != null) o.put("streak", sk).put("end", end);
            o.put("diamonds", diamonds);   /* the real value (0 = not in the message): the cube game never guesses one */
            out.onEvent(o.toString());
        } catch (Exception ignored) {}
    }

    /** Taps on the screen ("likes"): count is how many taps in this batch, total the room's running total. */
    void onLike(byte[] body) {
        Who who = null;
        long count = 0, total = 0;
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field == 2 && r.wire == 0) count = r.varint();
            else if (r.field == 3 && r.wire == 0) total = r.varint();
            else if (r.field == 5 && r.wire == 2) who = Who.parse(r.bytes());
            else r.skip();
        }
        if (who == null || count <= 0) return;
        try { JSONObject o = who.json().put("type", "like").put("count", count).put("total", total); if (curId != 0) o.put("id", String.valueOf(curId)); out.onEvent(o.toString()); } catch (Exception ignored) {}
    }

    /** How many people are watching now (field 3) and how many have come in total (field 7), every few seconds. */
    void onViewers(byte[] body) {
        long now = 0, total = 0;
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field == 3 && r.wire == 0) now = r.varint();
            else if (r.field == 7 && r.wire == 0) total = r.varint();
            else r.skip();
        }
        if (now <= 0 && total <= 0) return;
        try { out.onEvent(new JSONObject().put("type", "viewers").put("count", now).put("total", total).toString()); } catch (Exception ignored) {}
    }

    /** Follow or share (action 1 = follow; 2 and 3 = shares). */
    void onSocial(byte[] body) {
        Who who = null;
        long action = 0;
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field == 2 && r.wire == 2) who = Who.parse(r.bytes());
            else if (r.field == 4 && r.wire == 0) action = r.varint();
            else r.skip();
        }
        if (who == null || who.user.isEmpty() || action <= 0) return;
        try { out.onEvent(who.json().put("type", action == 1 ? "follow" : "share").toString()); } catch (Exception ignored) {}
    }

    /** Someone enters the live (action 1 = joined). */
    void onMember(byte[] body) {
        Who who = null;
        long action = 1;
        Proto.Reader r = new Proto.Reader(body);
        while (r.next()) {
            if (r.field == 2 && r.wire == 2) who = Who.parse(r.bytes());
            else if (r.field == 10 && r.wire == 0) action = r.varint();
            else r.skip();
        }
        if (who == null || who.user.isEmpty() || action > 1) return;
        try { out.onEvent(who.json().put("type", "join").toString()); } catch (Exception ignored) {}
    }

    void onChat(byte[] body) {
        Who who = null;
        String text = "";
        byte[] user = null;
        long ts = 0;
        // read the text first and the user apart: an odd profile must never cost a comment
        try {
            Proto.Reader r = new Proto.Reader(body);
            while (r.next()) {
                if (r.field == 1 && r.wire == 2) ts = createTime(r.bytes());
                else if (r.field == 2 && r.wire == 2) user = r.bytes();
                else if (r.field == 3 && r.wire == 2) text = r.string();
                else r.skip();
            }
        } catch (Exception e) { if (text.isEmpty()) throw e; }
        if (user != null) { try { who = Who.parse(user); } catch (Exception e) { log("Perfil no leído en un comentario: " + e.getMessage()); } }
        if (who == null) { who = new Who(); log("Comentario sin usuario: " + cut(text, 40)); }
        if (chats++ == 0) log("Primer comentario recibido");
        // remembered for the page's list (webChat): this comment came, and this display name is this id
        recentChats.put(who.nick + "\n" + text.trim().replaceAll("\\s+", " "), screenClock());
        if (!who.nick.isEmpty() && !who.user.isEmpty()) nickUser.put(who.nick, who.user);
        try {
            JSONObject o = who.json().put("type", "chat").put("text", text);
            if (curId != 0) o.put("id", String.valueOf(curId));
            // when it was written: comments that arrive late after a reconnection must not count for the next question
            if (ts > 1500000000000L) o.put("ts", ts);
            out.onEvent(o.toString());
        } catch (Exception ignored) {}
    }

    /** createTime (ms) from a message's common header. */
    private static long createTime(byte[] common) {
        try {
            Proto.Reader c = new Proto.Reader(common);
            while (c.next()) { if (c.field == 4 && c.wire == 0) return c.varint(); c.skip(); }
        } catch (Exception ignored) {}
        return 0;
    }

    static final class Who {
        String user = "", nick = "", avatar = "", avatarHD = "";

        static Who parse(byte[] b) {
            Who w = new Who();
            String id = "", display = "", thumb = "", medium = "", large = "";
            java.util.List<String> all = new java.util.ArrayList<>(), allM = new java.util.ArrayList<>(), allT = new java.util.ArrayList<>();
            Proto.Reader r = new Proto.Reader(b);
            while (r.next()) {
                if (r.field == 1 && r.wire == 0) id = Long.toUnsignedString(r.varint());
                else if (r.field == 3 && r.wire == 2) w.nick = r.string();
                else if (r.field == 9 && r.wire == 2) { byte[] x = r.bytes(); thumb = firstUrl(x); allT.addAll(urls(x)); }
                else if (r.field == 10 && r.wire == 2) { byte[] x = r.bytes(); medium = firstUrl(x); allM.addAll(urls(x)); }
                else if (r.field == 11 && r.wire == 2) { byte[] x = r.bytes(); large = firstUrl(x); all.addAll(urls(x)); }
                else if (r.field == 38 && r.wire == 2) display = r.string();
                else r.skip();
            }
            w.user = !display.isEmpty() ? display : id;
            if (w.nick.isEmpty()) w.nick = display;
            String a = !thumb.isEmpty() ? thumb : medium;
            w.avatar = a.startsWith("http://") || a.startsWith("https://") ? a : "";
            /* the big picture (720 px) for games that show the photo large, e.g. the cube solver */
            /* every link of every size, biggest first; the app tries them in order and keeps the first big picture */
            all.addAll(allM); all.addAll(allT);
            StringBuilder hd = new StringBuilder();
            for (String u : all) if ((u.startsWith("https://") || u.startsWith("http://")) && hd.indexOf(u) < 0) { if (hd.length() > 0) hd.append(' '); hd.append(u); }
            w.avatarHD = hd.toString();
            return w;
        }

        static java.util.List<String> urls(byte[] image) {
            java.util.List<String> l = new java.util.ArrayList<>();
            Proto.Reader r = new Proto.Reader(image);
            while (r.next()) { if (r.field == 1 && r.wire == 2) l.add(r.string()); else r.skip(); }
            return l;
        }

        static String firstUrl(byte[] image) {
            Proto.Reader r = new Proto.Reader(image);
            while (r.next()) { if (r.field == 1 && r.wire == 2) return r.string(); r.skip(); }
            return "";
        }

        JSONObject json() throws Exception {
            return new JSONObject().put("user", user).put("nick", nick).put("avatar", avatar).put("avatarHD", avatarHD);
        }
    }

    // ---------------------------------------------------------------- protobuf containers

    static final class Fetch {
        final List<Object[]> messages = new ArrayList<>();
        String cursor = "", internalExt = "", pushServer = "";
        boolean needAck;
        final Map<String, String> routeParams = new LinkedHashMap<>();

        static Fetch parse(byte[] b) {
            Fetch f = new Fetch();
            Proto.Reader r = new Proto.Reader(b);
            while (r.next()) {
                if (r.field == 1 && r.wire == 2) {
                    Proto.Reader m = new Proto.Reader(r.bytes());
                    String method = "";
                    byte[] payload = new byte[0];
                    long msgId = 0;
                    while (m.next()) {
                        if (m.field == 1 && m.wire == 2) method = m.string();
                        else if (m.field == 2 && m.wire == 2) payload = m.bytes();
                        else if (m.field == 3 && m.wire == 0) msgId = m.varint();
                        else m.skip();
                    }
                    f.messages.add(new Object[]{method, payload, msgId});
                } else if (r.field == 2 && r.wire == 2) f.cursor = r.string();
                else if (r.field == 5 && r.wire == 2) f.internalExt = r.string();
                else if (r.field == 7 && r.wire == 2) {
                    Proto.Reader e = new Proto.Reader(r.bytes());
                    String k = "", v = "";
                    while (e.next()) {
                        if (e.field == 1 && e.wire == 2) k = e.string();
                        else if (e.field == 2 && e.wire == 2) v = e.string();
                        else e.skip();
                    }
                    if (!k.isEmpty()) f.routeParams.put(k, v);
                } else if (r.field == 9 && r.wire == 0) f.needAck = r.varint() != 0;
                else if (r.field == 10 && r.wire == 2) f.pushServer = r.string();
                else r.skip();
            }
            return f;
        }
    }

    static byte[] frame(long logId, String type, byte[] payload) {
        return new Proto.Writer().varint(2, logId).string(6, "pb").string(7, type).bytes(8, payload).toBytes();
    }

    private long uniq() {
        long v = rnd.nextLong() & Long.MAX_VALUE;
        return v == 0 ? 1 : v;
    }

    // ---------------------------------------------------------------- HTTP helpers

    private Map<String, String> webParams() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("aid", "1988");
        m.put("app_language", "en");
        m.put("app_name", "tiktok_web");
        m.put("browser_language", "en-DE");
        m.put("browser_name", "Mozilla");
        m.put("browser_online", "true");
        m.put("browser_platform", "MacIntel");
        m.put("browser_version", UA.substring(UA.indexOf('/') + 1));
        m.put("cookie_enabled", "true");
        m.put("device_platform", "web_pc");
        m.put("focus_state", "true");
        m.put("from_page", "user");
        m.put("history_len", "10");
        m.put("is_fullscreen", "false");
        m.put("is_page_visible", "true");
        m.put("screen_height", "1080");
        m.put("screen_width", "1920");
        m.put("tz_name", "Europe/Berlin");
        m.put("referer", "https://www.tiktok.com/");
        m.put("root_referer", "https://www.tiktok.com/");
        m.put("channel", "tiktok_web");
        m.put("data_collection_enabled", "true");
        m.put("os", "mac");
        m.put("priority_region", "DE");
        m.put("region", "DE");
        m.put("user_is_login", "true");
        m.put("webcast_language", "en");
        m.put("device_id", deviceId);
        return m;
    }

    private Map<String, String> wsParams() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("version_code", "180800");
        m.put("aid", "1988");
        m.put("app_language", "en");
        m.put("app_name", "tiktok_web");
        m.put("browser_platform", "MacIntel");
        m.put("browser_language", "en-DE");
        m.put("browser_name", "Mozilla");
        m.put("browser_version", UA.substring(UA.indexOf('/') + 1));
        m.put("browser_online", "true");
        m.put("cookie_enabled", "true");
        m.put("tz_name", "Europe/Berlin");
        m.put("device_platform", "web");
        m.put("identity", "audience");
        m.put("live_id", "12");
        m.put("webcast_language", "en");
        m.put("ws_direct", "0");
        m.put("sup_ws_ds_opt", "1");
        m.put("update_version_code", "2.0.0");
        m.put("did_rule", "3");
        m.put("screen_height", "1080");
        m.put("screen_width", "1920");
        m.put("heartbeat_duration", "0");
        m.put("resp_content_type", "protobuf");
        m.put("history_comment_count", "6");
        m.put("client_enter", "1");
        m.put("last_rtt", String.valueOf(100 + rnd.nextDouble() * 100));
        m.put("User-Agent", UA);
        return m;
    }

    private String get(String url, String accept) throws IOException {
        Request req = new Request.Builder().url(url)
                .header("User-Agent", UA).header("Accept", accept).header("Accept-Language", "en-US,en;q=0.9")
                .header("Referer", "https://www.tiktok.com/").header("Origin", "https://www.tiktok.com")
                .header("Cookie", "tt-target-idc=useast1a" + (cookies.isEmpty() ? "" : "; " + allCookies()))
                .build();
        try (Response res = http.newCall(req).execute()) {
            for (String c : res.headers("Set-Cookie")) cookie(c);
            if (res.code() >= 400) throw new IOException("HTTP " + res.code());
            return res.body() == null ? "" : res.body().string();
        }
    }

    private void cookie(String setCookie) {
        String first = setCookie.split(";", 2)[0];
        int eq = first.indexOf('=');
        if (eq <= 0) return;
        try {
            cookies.put(java.net.URLDecoder.decode(first.substring(0, eq), "UTF-8"), java.net.URLDecoder.decode(first.substring(eq + 1), "UTF-8"));
        } catch (Exception e) {
            cookies.put(first.substring(0, eq), first.substring(eq + 1));
        }
    }

    private String allCookies() {
        StringBuilder s = new StringBuilder();
        for (Map.Entry<String, String> e : cookies.entrySet()) {
            if (s.length() > 0) s.append("; ");
            s.append(enc(e.getKey())).append('=').append(enc(e.getValue()));
        }
        return s.toString();
    }

    private String anonymousCookies() {
        StringBuilder s = new StringBuilder();
        outer:
        for (Map.Entry<String, String> e : cookies.entrySet()) {
            for (String n : SESSION_COOKIES) if (n.equals(e.getKey())) continue outer;
            if (s.length() > 0) s.append("; ");
            s.append(enc(e.getKey())).append('=').append(enc(e.getValue()));
        }
        return s.toString();
    }

    private String keyQuery(String sep) { return key.isEmpty() ? "" : sep + "apiKey=" + enc(key); }

    private static HttpUrl toHttp(String wsUrl) {
        String u = wsUrl.startsWith("wss://") ? "https://" + wsUrl.substring(6) : wsUrl.startsWith("ws://") ? "http://" + wsUrl.substring(5) : wsUrl;
        HttpUrl h = HttpUrl.parse(u);
        if (h == null) throw new IllegalArgumentException("Dirección de WebSocket no válida");
        return h;
    }

    static String query(Map<String, String> m) {
        StringBuilder s = new StringBuilder();
        for (Map.Entry<String, String> e : m.entrySet()) {
            if (s.length() > 0) s.append('&');
            s.append(enc(e.getKey())).append('=').append(enc(e.getValue()));
        }
        return s.toString();
    }

    static String enc(String s) {
        try { return URLEncoder.encode(s == null ? "" : s, "UTF-8"); } catch (Exception e) { return ""; }
    }

    private static byte[] gunzip(byte[] b) throws IOException {
        try (InputStream in = new GZIPInputStream(new ByteArrayInputStream(b)); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            return o.toByteArray();
        }
    }

    private static String jsonMessage(byte[] body) {
        try { return new JSONObject(new String(body, StandardCharsets.UTF_8)).optString("message", ""); } catch (Exception e) { return ""; }
    }

    private static String cut(String s, int n) { s = s == null ? "" : s.replace('\n', ' '); return s.length() > n ? s.substring(0, n) + "…" : s; }

    private void status(boolean ok, String text, String code) {
        try {
            JSONObject j = new JSONObject().put("type", "status").put("ok", ok).put("text", text);
            if (!code.isEmpty()) j.put("code", code);
            out.onEvent(j.toString());
        } catch (Exception ignored) {}
    }

    private void log(String line) { out.onLog(line); }
}
