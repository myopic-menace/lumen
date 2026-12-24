package com.ev.lumen;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.ProtocolException;
import java.util.ArrayList;
import java.util.List;

/* GitHub export against a fake GitHub: one commit for all files, nothing new when nothing changed,
   per-file fallback on an empty repository, and the refusals (public repo, bad names). */
public class GitHubExportTest {
    static int n = 0;
    static void ok(String name, boolean c) { if (!c) throw new AssertionError(name); n++; System.out.println("  ok " + name); }

    static final class Fake implements GitHubExport.Http {
        int drops = 0, busy = 0; // how many calls fail first: a lost connection, or a 503
        boolean isPrivate = true, emptyRepo = false, sameTree = false, noPatch = false;
        List<String> calls = new ArrayList<>();
        List<String> bodies = new ArrayList<>();
        @Override public GitHubExport.Resp call(String m, String url, String token, String body) throws java.io.IOException {
            String u = url.replace(GitHubExport.API + "/repos/me/data", "");
            calls.add(m + " " + u);
            bodies.add(body);
            if (drops > 0) { drops--; throw new java.net.SocketException("Connection reset"); }
            if (busy > 0) { busy--; return new GitHubExport.Resp(503, "{}"); }
            if (m.equals("GET") && u.isEmpty()) return new GitHubExport.Resp(200, "{\"private\":" + isPrivate + "}");
            if (m.equals("GET") && u.equals("/git/ref/heads/main")) return emptyRepo ? new GitHubExport.Resp(409, "{}") : new GitHubExport.Resp(200, "{\"object\":{\"sha\":\"c1\"}}");
            if (m.equals("GET") && u.equals("/git/commits/c1")) return new GitHubExport.Resp(200, "{\"tree\":{\"sha\":\"t1\"}}");
            if (m.equals("POST") && u.equals("/git/trees")) return new GitHubExport.Resp(201, "{\"sha\":\"" + (sameTree ? "t1" : "t2") + "\"}");
            if (m.equals("POST") && u.equals("/git/commits")) return new GitHubExport.Resp(201, "{\"sha\":\"c2\"}");
            if (m.equals("PATCH")) { if (noPatch) throw new ProtocolException("Invalid HTTP method: PATCH"); return new GitHubExport.Resp(200, "{}"); }
            if (m.equals("GET") && u.startsWith("/contents/")) return new GitHubExport.Resp(404, "{}");
            if (m.equals("PUT") && u.startsWith("/contents/")) return new GitHubExport.Resp(201, "{}");
            return new GitHubExport.Resp(500, "{}");
        }
    }

    static JSONArray files() throws Exception {
        return new JSONArray().put(new JSONObject().put("name", "lumen-days.csv").put("text", "date\n2026-12-12\n"))
            .put(new JSONObject().put("name", "lumen-food.csv").put("text", "date,food\n"));
    }

    public static void main(String[] a) throws Exception {
        Fake f = new Fake(); GitHubExport.http = f;
        GitHubExport.Result r = GitHubExport.push("me", "data", "main", "lumen", "tok", files(), "Lumen export");
        ok("pushes all files as one commit", r.files == 2 && "c2".equals(r.commit) && !r.unchanged
            && f.calls.contains("POST /git/trees") && f.calls.contains("PATCH /git/refs/heads/main") && !f.calls.toString().contains("PUT"));
        JSONObject tree = new JSONObject(f.bodies.get(f.calls.indexOf("POST /git/trees")));
        ok("tree builds on the branch and puts files in the folder", "t1".equals(tree.getString("base_tree"))
            && "lumen/lumen-days.csv".equals(tree.getJSONArray("tree").getJSONObject(0).getString("path")));
        ok("commit's parent is the branch head", new JSONObject(f.bodies.get(f.calls.indexOf("POST /git/commits"))).getJSONArray("parents").getString(0).equals("c1"));

        f = new Fake(); f.sameTree = true; GitHubExport.http = f;
        r = GitHubExport.push("me", "data", "main", "lumen", "tok", files(), "x");
        ok("no commit when nothing changed", r.unchanged && !f.calls.contains("POST /git/commits"));

        f = new Fake(); f.emptyRepo = true; GitHubExport.http = f;
        r = GitHubExport.push("me", "data", "main", "", "tok", files(), "x");
        ok("empty repository falls back to one file at a time", r.files == 2 && f.calls.contains("PUT /contents/lumen-days.csv"));

        f = new Fake(); f.noPatch = true; GitHubExport.http = f;
        r = GitHubExport.push("me", "data", "main", "", "tok", files(), "x");
        ok("an HTTP stack without PATCH still gets the files there", r.files == 2 && f.calls.contains("PUT /contents/lumen-food.csv"));

        f = new Fake(); f.isPrivate = false; GitHubExport.http = f;
        try { GitHubExport.push("me", "data", "main", "", "tok", files(), "x"); ok("refuses a public repo", false); }
        catch (Exception e) { ok("refuses a public repo", e.getMessage().contains("public") && f.calls.size() == 1); }

        try { GitHubExport.push("me", "data", "main", "../x", "tok", files(), "x"); ok("refuses a folder with ..", false); }
        catch (Exception e) { ok("refuses a folder with ..", e.getMessage().contains("folder")); }
        try { GitHubExport.push("me", "data", "main", "", "tok", new JSONArray().put(new JSONObject().put("name", "a/b").put("text", "")), "x"); ok("refuses a file name with a slash", false); }
        catch (Exception e) { ok("refuses a file name with a slash", e.getMessage().contains("Bad file name")); }

        GitHubExport.pauseMs = 1;
        f = new Fake(); f.drops = 2; GitHubExport.http = f;
        r = GitHubExport.push("me", "data", "main", "", "tok", files(), "x");
        ok("a connection that drops twice doesn't end the push", r.files == 2 && "c2".equals(r.commit) && f.calls.size() == 8);
        f = new Fake(); f.busy = 1; GitHubExport.http = f;
        ok("nor does GitHub being busy for a moment", GitHubExport.push("me", "data", "main", "", "tok", files(), "x").files == 2);
        f = new Fake(); f.drops = 99; GitHubExport.http = f;
        try { GitHubExport.push("me", "data", "main", "", "tok", files(), "x"); ok("no connection at all is said", false); }
        catch (java.io.IOException e) { ok("no connection at all is said, after three tries", f.calls.size() == 3); }
        System.out.println(n + " GitHub export tests passed");
    }
}
