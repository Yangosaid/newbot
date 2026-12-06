package com.yango.cita;

import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Bundle;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/**
 * Some Spanish government servers send their certificate without the intermediate CA certificate. Desktop Chrome
 * fetches the missing one from the address written inside the certificate ("AIA caIssuers"); Android's WebView does
 * not, and fails with SSL_UNTRUSTED. This does the same as Chrome: fetch the intermediates, then verify the complete
 * chain against Android's own trusted roots, plus host name and dates. Only then is the page allowed; anything that
 * does not verify (a fake certificate, a network that intercepts HTTPS) is still refused.
 */
final class ChainFix {
    private static final Map<String, Boolean> verdicts = new ConcurrentHashMap<>();
    private static final Map<String, X509Certificate> fetched = new ConcurrentHashMap<>();
    // DER of OID 1.3.6.1.5.5.7.48.2 (id-ad-caIssuers)
    private static final byte[] CA_ISSUERS = {0x06, 0x08, 0x2B, 0x06, 0x01, 0x05, 0x05, 0x07, 0x30, 0x02};

    /** blocking (network): call off the main thread. Returns "" if the chain verifies, else the reason. */
    static String verify(SslError e, String host) {
        try {
            if (e.getPrimaryError() != SslError.SSL_UNTRUSTED) return "error " + e.getPrimaryError() + " (not a missing-chain problem)";
            X509Certificate leaf = x509(e.getCertificate());
            if (leaf == null) return "no certificate";
            String fp = hex(MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded())) + "|" + host;
            Boolean v = verdicts.get(fp);
            if (v != null) return v ? "" : "refused before";
            leaf.checkValidity();
            if (!hostMatches(leaf, host)) { verdicts.put(fp, false); return "host name does not match"; }
            X509TrustManager tm = systemTrust();
            List<X509Certificate> chain = new ArrayList<>();
            chain.add(leaf);
            String last = "";
            for (int i = 0; i < 4; i++) {
                try {
                    tm.checkServerTrusted(chain.toArray(new X509Certificate[0]), "RSA".equals(leaf.getPublicKey().getAlgorithm()) ? "RSA" : "ECDHE_ECDSA");
                    verdicts.put(fp, true);
                    Diag.line("🔗 chain fixed for " + host + ": " + names(chain));
                    return "";
                } catch (Exception notYet) { last = String.valueOf(notYet); }
                X509Certificate top = chain.get(chain.size() - 1);
                if (top.getSubjectX500Principal().equals(top.getIssuerX500Principal())) break;   // self-signed and still not trusted
                String url = aia(top);
                if (url == null) { last = "no issuer address in " + top.getSubjectX500Principal().getName(); break; }
                X509Certificate issuer = fetch(url, top);
                if (issuer == null) { last = "could not fetch " + url; break; }
                chain.add(issuer);
            }
            verdicts.put(fp, false);
            return "chain not trusted: " + last;
        } catch (Exception ex) { return String.valueOf(ex); }
    }

    private static X509Certificate x509(SslCertificate c) throws Exception {
        if (c == null) return null;
        if (android.os.Build.VERSION.SDK_INT >= 29 && c.getX509Certificate() != null) return (X509Certificate) c.getX509Certificate();
        Bundle b = SslCertificate.saveState(c);
        byte[] der = b == null ? null : b.getByteArray("x509-certificate");
        return der == null ? null : (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
    }

    private static X509TrustManager systemTrust() throws Exception {
        TrustManagerFactory f = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        f.init((KeyStore) null);
        for (TrustManager t : f.getTrustManagers()) if (t instanceof X509TrustManager) return (X509TrustManager) t;
        throw new IllegalStateException("no trust manager");
    }

    private static boolean hostMatches(X509Certificate c, String host) throws Exception {
        host = host.toLowerCase(Locale.ROOT);
        Collection<List<?>> sans = c.getSubjectAlternativeNames();
        if (sans == null) return false;
        for (List<?> s : sans) {
            if (!Integer.valueOf(2).equals(s.get(0))) continue;
            String n = String.valueOf(s.get(1)).toLowerCase(Locale.ROOT);
            if (n.equals(host)) return true;
            if (n.startsWith("*.")) { String base = n.substring(1); if (host.endsWith(base) && host.indexOf('.') == host.length() - base.length()) return true; }
        }
        return false;
    }

    /** the caIssuers URL from the Authority Information Access extension */
    private static String aia(X509Certificate c) {
        byte[] ext = c.getExtensionValue("1.3.6.1.5.5.7.1.1");
        if (ext == null) return null;
        for (int i = 0; i + CA_ISSUERS.length + 2 < ext.length; i++) {
            boolean m = true;
            for (int j = 0; j < CA_ISSUERS.length && m; j++) m = ext[i + j] == CA_ISSUERS[j];
            if (!m) continue;
            int k = i + CA_ISSUERS.length;
            if ((ext[k] & 0xff) != 0x86) continue;          // [6] uniformResourceIdentifier
            int len = ext[k + 1] & 0xff, off = k + 2;
            if (len > 0x80) { int nb = len & 0x7f; len = 0; for (int q = 0; q < nb; q++) len = (len << 8) | (ext[off++] & 0xff); }
            if (off + len > ext.length) return null;
            String u = new String(ext, off, len, StandardCharsets.US_ASCII);
            if (u.startsWith("http")) return u;
        }
        return null;
    }

    private static X509Certificate fetch(String url, X509Certificate child) {
        X509Certificate cached = fetched.get(url);
        if (cached != null) return cached;
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(12000); h.setReadTimeout(15000);
            h.setInstanceFollowRedirects(true);
            try (InputStream in = h.getInputStream()) {
                byte[] b = in.readAllBytes();
                Collection<? extends Certificate> cs = CertificateFactory.getInstance("X.509").generateCertificates(new ByteArrayInputStream(b));
                for (Certificate x : cs) {
                    X509Certificate xc = (X509Certificate) x;
                    if (!xc.getSubjectX500Principal().equals(child.getIssuerX500Principal())) continue;
                    child.verify(xc.getPublicKey());            // really the issuer of this certificate
                    fetched.put(url, xc);
                    Diag.line("🔗 fetched issuer " + xc.getSubjectX500Principal().getName() + " from " + url);
                    return xc;
                }
            }
            Diag.line("🔗 " + url + ": no matching issuer inside");
        } catch (Exception ex) { Diag.line("🔗 fetch " + url + " failed: " + ex); }
        return null;
    }

    private static String names(List<X509Certificate> l) {
        StringBuilder s = new StringBuilder();
        for (X509Certificate c : l) s.append(" ← ").append(c.getSubjectX500Principal().getName());
        return s.toString();
    }
    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }
}
