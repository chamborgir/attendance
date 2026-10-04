import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// During `npm run dev`, run the Vercel functions in /api locally so that
// features like adding and removing volunteers work without deploying.
function localApi(env) {
    return {
        name: "local-api",
        configureServer(server) {
            Object.assign(process.env, env); // makes SUPABASE_SERVICE_ROLE_KEY from .env visible to the function
            server.middlewares.use("/api", async (req, res, next) => {
                const name = (req.url || "")
                    .split("?")[0]
                    .replace(/^\/|\/$/g, "");
                if (!/^[a-z0-9-]+$/i.test(name)) return next();

                const send = (code, body) => {
                    res.statusCode = code;
                    res.setHeader("Content-Type", "application/json");
                    res.end(JSON.stringify(body));
                };
                try {
                    const chunks = [];
                    for await (const c of req) chunks.push(c);
                    const raw = Buffer.concat(chunks).toString();
                    req.body = raw ? JSON.parse(raw) : {};
                    res.status = (code) => {
                        res.statusCode = code;
                        return res;
                    };
                    res.json = (body) => send(res.statusCode || 200, body);

                    const mod = await server.ssrLoadModule(`/api/${name}.js`);
                    await mod.default(req, res);
                } catch (e) {
                    const missing =
                        /Failed to load url|Cannot find module/i.test(
                            String(e.message),
                        );
                    send(missing ? 404 : 500, {
                        error: missing ? "Not found" : e.message,
                    });
                }
            });
        },
    };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), ""); // '' = also load variables without the VITE_ prefix
    return { plugins: [react(), localApi(env)] };
});
