package com.yango.cita;

import android.content.Context;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Build;

import java.io.InputStream;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Second line of defence for the Spanish government portals (network_security_config is the first): when WebView
 * still reports an SSL error for a *.gob.es host, the leaf certificate is checked here against the official FNMT-RCM
 * CAs bundled in res/raw — signature by one of them, validity dates and hostname — and only then is the load allowed.
 * Anything else (other hosts, other issuers, expired, wrong name, not an SSL_UNTRUSTED error) stays rejected.
 */
final class FnmtTrust {
    private static final int[] RAW = {R.raw.fnmt_raiz_rcm, R.raw.fnmt_raiz_rcm_g2, R.raw.fnmt_raiz_ss, R.raw.fnmt_raiz_ss_g2r,
            R.raw.fnmt_raiz_ss_g2r_cruzado, R.raw.fnmt_componentes_informaticos, R.raw.fnmt_ss_tipo1, R.raw.fnmt_ss_tipo2,
            R.raw.fnmt_ss_tipo1_g2, R.raw.fnmt_ss_tipo2_g2, R.raw.fnmt_ss_tipo2_g2r, R.raw.fnmt_sector_publico_g2};
    private static List<X509Certificate> cas;

    static final class Result {
        final boolean ok; final String why, info;
        Result(boolean ok, String why, String info) { this.ok = ok; this.why = why; this.info = info; }
    }

    private FnmtTrust() {}

    static synchronized List<X509Certificate> cas(Context c) {
        if (cas != null) return cas;
        List<X509Certificate> l = new ArrayList<>();
        try {
            CertificateFactory cf = CertificateFactory.getInstance("X.509");
            for (int id : RAW) {
                try (InputStream in = c.getResources().openRawResource(id)) { l.add((X509Certificate) cf.generateCertificate(in)); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        cas = l;
        return l;
    }

    static boolean isGovHost(String url) {
        try {
            String h = Uri.parse(url).getHost();
            if (h == null) return false;
            h = h.toLowerCase(Locale.ROOT);
            return h.equals("gob.es") || h.endsWith(".gob.es");
        } catch (Exception e) { return false; }
    }

    /** Leaf X509 from the WebView error (API 29+), or null. */
    static X509Certificate leaf(SslError e) {
        if (e == null || Build.VERSION.SDK_INT < 29) return null;
        try { SslCertificate sc = e.getCertificate(); return sc == null ? null : sc.getX509Certificate(); } catch (Throwable t) { return null; }
    }

    /** "subject | issuer | notBefore..notAfter | sha256" for the diagnostic log (certificate metadata only, no user data). */
    static String describe(X509Certificate x) {
        if (x == null) return "no-leaf";
        try {
            return "subj=" + x.getSubjectX500Principal().getName() + " | iss=" + x.getIssuerX500Principal().getName()
                    + " | " + x.getNotBefore() + ".." + x.getNotAfter() + " | sha256=" + sha256(x);
        } catch (Exception ex) { return "describe-failed"; }
    }

    static String sha256(X509Certificate x) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(x.getEncoded());
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.ROOT, "%02X", b));
            return sb.toString();
        } catch (Exception e) { return "?"; }
    }

    /** Verify the leaf for the given URL against the bundled FNMT CAs. Never trusts anything else. */
    static Result verify(Context c, SslError e) {
        String url = e == null ? "" : e.getUrl();
        if (!isGovHost(url)) return new Result(false, "not_gov_host", "");
        if (e.getPrimaryError() != SslError.SSL_UNTRUSTED) return new Result(false, "primary=" + e.getPrimaryError(), "");
        X509Certificate leaf = leaf(e);
        String info = describe(leaf);
        if (leaf == null) return new Result(false, "no_leaf_api", info);
        Date now = new Date();
        try { leaf.checkValidity(now); } catch (Exception ex) { return new Result(false, "leaf_dates", info); }
        String host = Uri.parse(url).getHost().toLowerCase(Locale.ROOT);
        if (!hostMatches(leaf, host)) return new Result(false, "hostname", info);
        boolean[] basic = null;
        try { basic = leaf.getKeyUsage(); } catch (Exception ignored) {}
        if (basic != null && !basic[0]) return new Result(false, "key_usage", info);   // digitalSignature required for TLS server
        for (X509Certificate ca : cas(c)) {
            if (!ca.getSubjectX500Principal().equals(leaf.getIssuerX500Principal())) continue;
            try {
                ca.checkValidity(now);
                leaf.verify(ca.getPublicKey());
                return new Result(true, "fnmt:" + ca.getSubjectX500Principal().getName(), info);
            } catch (Exception ignored) {}
        }
        return new Result(false, "issuer_not_fnmt", info);
    }

    private static boolean hostMatches(X509Certificate x, String host) {
        try {
            Collection<List<?>> sans = x.getSubjectAlternativeNames();
            if (sans != null) for (List<?> san : sans) {
                if (san.size() < 2 || !(san.get(0) instanceof Integer) || (Integer) san.get(0) != 2) continue;
                if (dnsMatch(String.valueOf(san.get(1)).toLowerCase(Locale.ROOT), host)) return true;
            }
        } catch (Exception ignored) {}
        return false;   // modern TLS: SAN is mandatory, CN alone is not accepted
    }

    private static boolean dnsMatch(String pattern, String host) {
        if (pattern.equals(host)) return true;
        if (pattern.startsWith("*.")) {
            String rest = pattern.substring(2);
            int dot = host.indexOf('.');
            return dot > 0 && host.substring(dot + 1).equals(rest) && !rest.isEmpty();
        }
        return false;
    }
}
