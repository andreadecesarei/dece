package it.dece.origamidiagrammer;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.content.pm.PackageInfo;
import android.os.Build;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Accesso ai file tramite il selettore di sistema (Storage Access Framework)
 * e stampa / salvataggio in PDF tramite il servizio di stampa di Android.
 */
@CapacitorPlugin(name = "OrigamiFiles")
public class OrigamiFilesPlugin extends Plugin {

    private WebView printView; // tenuta in vita finché la stampa è in corso

    // ---------------------------------------------------------------- salvataggio

    @PluginMethod
    public void createDocument(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "application/octet-stream"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "file"));
        startActivityForResult(call, i, "createDocumentResult");
    }

    @ActivityCallback
    private void createDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = resultUri(result);
        if (uri == null) { cancelled(call); return; }
        try {
            persist(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            write(uri, call.getString("data", ""), Boolean.TRUE.equals(call.getBoolean("base64", false)));
            JSObject r = new JSObject();
            r.put("uri", uri.toString());
            r.put("name", displayName(uri));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Impossibile scrivere il file: " + e.getMessage());
        }
    }

    @PluginMethod
    public void writeUri(PluginCall call) {
        try {
            Uri uri = Uri.parse(call.getString("uri", ""));
            write(uri, call.getString("data", ""), Boolean.TRUE.equals(call.getBoolean("base64", false)));
            JSObject r = new JSObject();
            r.put("uri", uri.toString());
            r.put("name", displayName(uri));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Impossibile scrivere il file: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- apertura

    @PluginMethod
    public void openDocument(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        JSArray mimes = call.getArray("mimes");
        try {
            if (mimes != null && mimes.length() > 0) {
                String[] arr = new String[mimes.length()];
                for (int k = 0; k < arr.length; k++) arr[k] = mimes.getString(k);
                i.putExtra(Intent.EXTRA_MIME_TYPES, arr);
            }
        } catch (Exception ignored) { }
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "openDocumentResult");
    }

    @ActivityCallback
    private void openDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = resultUri(result);
        if (uri == null) { cancelled(call); return; }
        try {
            int flags = result.getData().getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            persist(uri, flags);
            byte[] data = read(uri);
            JSObject r = new JSObject();
            r.put("uri", uri.toString());
            r.put("name", displayName(uri));
            r.put("writable", (flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0);
            if (Boolean.TRUE.equals(call.getBoolean("base64", false))) r.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            else r.put("content", new String(data, StandardCharsets.UTF_8));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Impossibile leggere il file: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- cartella

    @PluginMethod
    public void saveToFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        startActivityForResult(call, i, "saveToFolderResult");
    }

    @ActivityCallback
    private void saveToFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = resultUri(result);
        if (tree == null) { cancelled(call); return; }
        try {
            ContentResolver cr = getContext().getContentResolver();
            Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            JSArray files = call.getArray("files");
            int n = 0;
            for (int k = 0; files != null && k < files.length(); k++) {
                JSONObject f = files.getJSONObject(k);
                Uri doc = DocumentsContract.createDocument(cr, parent, f.optString("mime", "application/octet-stream"), f.optString("name", "file"));
                if (doc == null) throw new Exception("creazione di " + f.optString("name") + " non riuscita");
                write(doc, f.optString("content", ""), f.optBoolean("base64", false));
                n++;
            }
            JSObject r = new JSObject();
            r.put("folder", displayName(parent));
            r.put("count", n);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Impossibile salvare i file: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- stampa / PDF

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html", "");
        final String name = call.getString("name", "Origami Diagrammer");
        final double wMm = call.getDouble("widthMm", 210.0);
        final double hMm = call.getDouble("heightMm", 297.0);
        getActivity().runOnUiThread(() -> {
            try {
                WebView wv = new WebView(getActivity());
                wv.getSettings().setJavaScriptEnabled(false);
                wv.setWebViewClient(new WebViewClient() {
                    private boolean done = false;
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (done) return;
                        done = true;
                        try {
                            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                            PrintDocumentAdapter ad = view.createPrintDocumentAdapter(name);
                            int wMils = (int) Math.round(wMm / 25.4 * 1000), hMils = (int) Math.round(hMm / 25.4 * 1000);
                            PrintAttributes.MediaSize ms = new PrintAttributes.MediaSize("origami_" + wMils + "x" + hMils, "Pagina del diagramma", wMils, hMils);
                            PrintAttributes attrs = new PrintAttributes.Builder()
                                .setMediaSize(ms)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build();
                            pm.print(name, ad, attrs);
                            call.resolve();
                        } catch (Exception e) {
                            call.reject("Stampa non disponibile: " + e.getMessage());
                        }
                    }
                });
                printView = wv;
                wv.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject("Stampa non disponibile: " + e.getMessage());
            }
        });
    }

    // ---------------------------------------------------------------- aggiornamenti
    // Le release dell'app sono pubblicate su GitHub: si accetta solo questo repository.
    private static final String API_PREFIX = "https://api.github.com/repos/andreadecesarei/dece/";
    private static final String DL_PREFIX = "https://github.com/andreadecesarei/dece/releases/download/";

    @PluginMethod
    public void appInfo(PluginCall call) {
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject r = new JSObject();
            long code = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            r.put("build", code);
            r.put("version", pi.versionName);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void getText(PluginCall call) {
        final String url = call.getString("url", "");
        if (!url.startsWith(API_PREFIX)) { call.reject("Indirizzo non consentito"); return; }
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setRequestProperty("Accept", "application/vnd.github+json");
                c.setRequestProperty("User-Agent", "OrigamiDiagrammer");
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("risposta HTTP " + code);
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                try (InputStream is = c.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                }
                JSObject r = new JSObject();
                r.put("text", new String(bo.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Connessione non riuscita: " + e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        final String url = call.getString("url", "");
        final String name = call.getString("name", "aggiornamento.apk").replaceAll("[^A-Za-z0-9._-]", "_");
        if (!url.startsWith(DL_PREFIX)) { call.reject("Indirizzo non consentito"); return; }
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (dir.exists()) { File[] old = dir.listFiles(); if (old != null) for (File f : old) f.delete(); }
                dir.mkdirs();
                File out = new File(dir, name);
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "OrigamiDiagrammer");
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("risposta HTTP " + code);
                long total = c.getContentLengthLong(), loaded = 0, lastSent = 0;
                try (InputStream is = c.getInputStream(); FileOutputStream os = new FileOutputStream(out)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        os.write(buf, 0, n);
                        loaded += n;
                        if (loaded - lastSent > 131072) {
                            lastSent = loaded;
                            JSObject p = new JSObject();
                            p.put("loaded", loaded);
                            p.put("total", total);
                            notifyListeners("updateProgress", p);
                        }
                    }
                }
                if (total > 0 && loaded != total) throw new Exception("scaricamento incompleto");
                JSObject r = new JSObject();
                r.put("file", out.getAbsolutePath());
                r.put("size", loaded);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Scaricamento non riuscito: " + e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        try {
            File f = new File(call.getString("file", ""));
            File dir = new File(getContext().getCacheDir(), "updates");
            if (!f.exists() || !dir.getCanonicalPath().equals(f.getParentFile().getCanonicalPath())) {
                call.reject("File di aggiornamento non trovato");
                return;
            }
            JSObject r = new JSObject();
            if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                // l'utente deve consentire una volta "Installa app sconosciute" per questa app
                Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(s);
                r.put("needsPermission", true);
                call.resolve(r);
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            r.put("started", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Installazione non avviata: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- utilità

    private Uri resultUri(ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) return null;
        return result.getData().getData();
    }

    private void cancelled(PluginCall call) {
        JSObject r = new JSObject();
        r.put("cancelled", true);
        call.resolve(r);
    }

    private void persist(Uri uri, int flags) {
        if (flags == 0) return;
        try { getContext().getContentResolver().takePersistableUriPermission(uri, flags); } catch (Exception ignored) { }
    }

    private void write(Uri uri, String data, boolean base64) throws Exception {
        byte[] bytes = base64 ? Base64.decode(data, Base64.DEFAULT) : data.getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (os == null) throw new Exception("flusso non disponibile");
            os.write(bytes);
        }
    }

    private byte[] read(Uri uri) throws Exception {
        try (InputStream is = getContext().getContentResolver().openInputStream(uri)) {
            if (is == null) throw new Exception("flusso non disponibile");
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toByteArray();
        }
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String s = c.getString(0);
                if (s != null) return s;
            }
        } catch (Exception ignored) { }
        String p = uri.getLastPathSegment();
        return p == null ? "file" : p.substring(p.lastIndexOf('/') + 1);
    }
}
