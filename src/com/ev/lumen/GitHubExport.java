package com.ev.lumen;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.ProtocolException;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/* Pushes export files to a GitHub repository. Lumen only talks to api.github.com, only when the
   person has turned internet on for this, and refuses any repository that GitHub doesn't report as
   private. All files go in as one commit (Git data API); if the branch has no commits yet, it falls
   back to the contents API, one commit per file. Plain Java apart from the network, so the JVM test
   can drive it with a fake transport. */
final class GitHubExport {
    private GitHubExport() { }

    static final String NAME_OK = "[A-Za-z0-9_.-]{1,100}";
    static final String API = "https://api.github.com";

    static final class Result { int files; String repo; String commit; boolean unchanged; }
    static final class Resp { int code; String body; Resp(int c, String b) { code = c; body = b; } }

    /* The network, swappable for tests. */
    interface Http { Resp call(String method, String url, String token, String body) throws IOException; }

    static Http http = new Http() {
        @Override public Resp call(String method, String url, String token, String body) throws IOException { return send(method, url, token, body); }
    };

    static final int TRIES = 3;
    static long pauseMs = 1500;

    /* One dropped connection or a moment's trouble at GitHub doesn't end the whole push. Everything but the per-file
       write can be asked twice without harm: the same tree, a commit nobody points at, the branch set to the same commit. */
    private static Resp call(String method, String url, String token, String body) throws Exception {
        for (int i = 1; ; i++) {
            try {
                Resp r = http.call(method, url, token, body);
                if (i >= TRIES || r.code != 502 && r.code != 503 && r.code != 504) return r;
            } catch (ProtocolException e) { throw e; }
            catch (IOException e) { if (i >= TRIES) throw e; }
            Thread.sleep(pauseMs * i);
        }
    }

    static Result push(String owner, String repo, String branch, String dir, String token, JSONArray files, String message) throws Exception {
        if (owner == null || !owner.matches(NAME_OK) || repo == null || !repo.matches(NAME_OK)) throw new Exception("Check the owner and repository names.");
        if (token == null || token.isEmpty()) throw new Exception("Add a GitHub token first.");
        if (branch == null || branch.isEmpty()) branch = "main";
        if (!branch.matches("[A-Za-z0-9_./-]{1,100}") || branch.contains("..")) throw new Exception("Check the branch name.");
        dir = dir == null ? "" : dir.replaceAll("^/+|/+$", "");
        if (!dir.matches("[A-Za-z0-9_./ -]{0,100}") || dir.contains("..")) throw new Exception("Check the folder name.");
        for (int i = 0; i < files.length(); i++) {
            String name = files.getJSONObject(i).getString("name");
            if (!name.matches("[A-Za-z0-9_.-]{1,80}")) throw new Exception("Bad file name " + name);
        }
        String base = API + "/repos/" + owner + "/" + repo;

        Resp r = call("GET", base, token, null);
        if (r.code == 404) throw new Exception("GitHub can't find " + owner + "/" + repo + " with this token.");
        if (r.code == 401) throw new Exception("GitHub didn't accept the token.");
        if (r.code != 200) throw new Exception("GitHub answered " + r.code + ".");
        if (!new JSONObject(r.body).optBoolean("private", false))
            throw new Exception(owner + "/" + repo + " is public. Lumen only exports to a private repository.");

        Result res = new Result();
        res.repo = owner + "/" + repo;
        String prefix = dir.isEmpty() ? "" : dir + "/";

        Resp ref = call("GET", base + "/git/ref/heads/" + encodePath(branch), token, null);
        if (ref.code == 200) {
            try { return oneCommit(base, branch, prefix, token, files, message, new JSONObject(ref.body).getJSONObject("object").getString("sha"), res); }
            catch (ProtocolException e) { /* this HTTP stack can't PATCH: fall back below */ }
        } else if (ref.code != 404 && ref.code != 409) throw new Exception("GitHub answered " + ref.code + " for the branch " + branch + ".");
        return perFile(base, branch, prefix, token, files, message, res);
    }

    private static Result oneCommit(String base, String branch, String prefix, String token, JSONArray files, String message, String head, Result res) throws Exception {
        Resp c = call("GET", base + "/git/commits/" + head, token, null);
        if (c.code != 200) throw new Exception("GitHub answered " + c.code + " reading the branch.");
        String baseTree = new JSONObject(c.body).getJSONObject("tree").getString("sha");
        JSONArray tree = new JSONArray();
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            tree.put(new JSONObject().put("path", prefix + f.getString("name")).put("mode", "100644").put("type", "blob").put("content", f.getString("text")));
        }
        Resp t = call("POST", base + "/git/trees", token, new JSONObject().put("base_tree", baseTree).put("tree", tree).toString());
        writeError(t, res.repo, "the files");
        String newTree = new JSONObject(t.body).getString("sha");
        if (newTree.equals(baseTree)) { res.unchanged = true; res.commit = head; res.files = files.length(); return res; }
        Resp k = call("POST", base + "/git/commits", token,
            new JSONObject().put("message", message).put("tree", newTree).put("parents", new JSONArray().put(head)).toString());
        writeError(k, res.repo, "the commit");
        String commit = new JSONObject(k.body).getString("sha");
        Resp u = call("PATCH", base + "/git/refs/heads/" + encodePath(branch), token, new JSONObject().put("sha", commit).put("force", false).toString());
        if (u.code == 422) throw new Exception("The branch " + branch + " moved while Lumen was pushing. Try again.");
        writeError(u, res.repo, "the branch " + branch);
        res.commit = commit;
        res.files = files.length();
        return res;
    }

    private static Result perFile(String base, String branch, String prefix, String token, JSONArray files, String message, Result res) throws Exception {
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            String path = prefix + f.getString("name");
            String url = base + "/contents/" + encodePath(path);
            Resp ex = call("GET", url + "?ref=" + URLEncoder.encode(branch, "UTF-8"), token, null);
            JSONObject put = new JSONObject();
            put.put("message", message);
            put.put("branch", branch);
            put.put("content", Base64.getEncoder().encodeToString(f.getString("text").getBytes(StandardCharsets.UTF_8)));
            if (ex.code == 200) put.put("sha", new JSONObject(ex.body).optString("sha"));
            Resp w = http.call("PUT", url, token, put.toString());
            if (w.code == 409 || w.code == 422) throw new Exception("GitHub refused " + path + " (" + w.code + "). Check that the branch " + branch + " exists.");
            writeError(w, res.repo, path);
            res.files++;
        }
        return res;
    }

    private static void writeError(Resp w, String repo, String what) throws Exception {
        if (w.code == 200 || w.code == 201) return;
        if (w.code == 404 || w.code == 403) throw new Exception("The token can read " + repo + " but not write to it. Give it Contents: Read and write.");
        throw new Exception("GitHub answered " + w.code + " for " + what + ".");
    }

    static String encodePath(String p) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (String part : p.split("/")) { if (sb.length() > 0) sb.append('/'); sb.append(URLEncoder.encode(part, "UTF-8").replace("+", "%20")); }
        return sb.toString();
    }

    private static Resp send(String method, String url, String token, String body) throws IOException {
        if (!url.startsWith(API + "/")) throw new IOException("Lumen only talks to api.github.com");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setRequestMethod(method); // Android's HTTP stack accepts PATCH; a stack that doesn't throws ProtocolException
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Accept", "application/vnd.github+json");
            c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
            c.setRequestProperty("User-Agent", "Lumen");
            c.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = c.getResponseCode();
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            return new Resp(code, in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8));
        } finally { c.disconnect(); }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536]; int r;
            while ((r = i.read(b)) > 0) o.write(b, 0, r);
            return o.toByteArray();
        }
    }
}
