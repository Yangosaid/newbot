package com.sandbox.ai;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;

/** Serves downloaded files to other apps (open, share, install APK): content://com.sandbox.ai.files/{file|model}/{name} */
public class FilesProvider extends ContentProvider {
    static final String AUTH = "com.sandbox.ai.files";

    static Uri uri(String kind, String name) { return Uri.parse("content://" + AUTH + "/" + kind + "/" + Uri.encode(name)); }

    static String mime(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".apk")) return "application/vnd.android.package-archive";
        int k = n.lastIndexOf('.');
        String m = k >= 0 ? MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substring(k + 1)) : null;
        return m != null ? m : "application/octet-stream";
    }

    private File file(Uri u) throws FileNotFoundException {
        if (u.getPathSegments().size() != 2) throw new FileNotFoundException();
        Core core = Core.get(getContext());
        File dir = "model".equals(u.getPathSegments().get(0)) ? core.modelsDir() : core.filesDir();
        File f = new File(dir, Core.safeName(u.getPathSegments().get(1)));
        if (!f.exists()) throw new FileNotFoundException();
        return f;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return mime(u.getLastPathSegment()); }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] proj, String sel, String[] args, String sort) {
        try {
            File f = file(u);
            MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            c.addRow(new Object[]{f.getName(), f.length()});
            return c;
        } catch (FileNotFoundException e) { return null; }
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
