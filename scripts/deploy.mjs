import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

// 配信先の取り違えを Wrangler の起動前に検出する。
const targets = {
  dev: {
    worker: "denomoto-portfolio-dev", host: "dev.denomoto.ai", env: "dev",
    db: "denomoto-contact-dev", id: "0efa09bc-0cba-478e-9a5b-07a0eaff58d5",
    key: "0x4AAAAAAHH3RB-GL3aNMTKZ", hosts: "dev.denomoto.ai,localhost,127.0.0.1",
  },
  prod: {
    worker: "denomoto-portfolio", host: "denomoto.ai", env: "",
    db: "denomoto-contact", id: "19f30bfa-71d9-444d-b1b1-6faac1c7fec4",
    key: "0x4AAAAAAHH3Q2FWAtl0qPr_", hosts: "denomoto.ai",
  },
};
const [stage, option, ...extra] = process.argv.slice(2);
assert.ok(Object.hasOwn(targets, stage) && (!option || option === "--dry-run") && !extra.length,
  "Usage: node scripts/deploy.mjs dev|prod [--dry-run]");
const config = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
assert.equal(config.account_id, "f40933bfdfe865ca7d80c0a23d7aacb7");
assert.equal(config.main, "./src/worker.js");
for (const [name, target] of Object.entries(targets)) {
  const worker = name === "prod" ? config : config.env[name];
  assert.equal(worker.name, target.worker);
  assert.deepEqual(worker.routes, [{ pattern: target.host, custom_domain: true }]);
  assert.equal(worker.route, undefined);
  assert.deepEqual(worker.assets, { directory: "./dist", binding: "ASSETS", run_worker_first: ["/api", "/api/*"] });
  assert.deepEqual(worker.d1_databases, [{
    binding: "DB", database_name: target.db, database_id: target.id, migrations_dir: "migrations",
  }]);
  assert.equal(worker.vars.TURNSTILE_SITE_KEY, target.key);
  assert.equal(worker.vars.TURNSTILE_HOSTNAMES, target.hosts);
}
const target = targets[stage];
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "HEAD");
if (!option) {
  assert.equal(git("status", "--porcelain"), "", "未コミットの変更があります");
  if (stage === "prod") {
    assert.equal(git("branch", "--show-current"), "main");
    assert.equal(git("ls-remote", "origin", "refs/heads/main").split(/\s/)[0], commit);
  }
}

function wrangler(...args) {
  const output = execFileSync("node_modules/.bin/wrangler", [
    "versions", ...args, "--config", "wrangler.jsonc", "--env", target.env, "--name", target.worker,
  ], {
    encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true", NO_COLOR: "1" },
  });
  console.log(output);
  return output;
}

async function verify() {
  const urls = ["/", "/archive/", "/privacy/", "/llms.txt", "/llms-full.txt", "/events.json", "/works.json",
    ...fs.readdirSync("dist/fonts").filter(f => f.endsWith(".woff2")).map(f => "/fonts/" + f)];
  async function get(path) {
    const response = await fetch("https://" + target.host + path, {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
    });
    assert.equal(response.status, 200, path);
    return response;
  }
  const cfg = await (await get("/api/contact-config")).json();
  assert.equal(cfg.siteKey, target.key);
  await Promise.all(urls.map(async path => {
    const actual = Buffer.from(await (await get(path)).arrayBuffer());
    const expected = fs.readFileSync("dist" + path + (path.endsWith("/") ? "index.html" : ""));
    assert.ok(actual.equals(expected), path + " の配信内容がビルドと一致しません");
  }));
  console.log(target.host, urls.length + " ファイルと問い合わせ設定を確認しました");
}

console.log(target.worker, target.host, target.db, commit);
if (option === "--dry-run") {
  wrangler("upload", "--dry-run", "--keep-vars");
} else {
  const message = "Deploy enochan/portfolio " + commit.slice(0, 12) + " to " + stage;
  const output = wrangler("upload", "--keep-vars", "--message", message);
  const version = output.match(/Worker Version ID:\s*([0-9a-f-]{36})/i)?.[1];
  assert.ok(version, "Worker Version ID がありません");
  wrangler("deploy", version + "@100%", "--message", message, "--yes");
  for (let i = 0; ; ++i) {
    try {
      await verify();
      break;
    } catch (error) {
      if (i >= 9) throw error;
      console.warn(error.message);
      await wait(3000);
    }
  }
}
