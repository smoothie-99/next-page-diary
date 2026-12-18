import { test } from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import tls from "node:tls";
import postgres from "postgres";
import { databaseTls } from "../server/database-tls.js";

test("Supabase pooler와 직접 연결은 공식 CA와 실제 호스트 이름을 검증한다", () => {
  for (const host of [
    "aws-0-ap-northeast-2.pooler.supabase.com",
    "db.example.supabase.co",
  ]) {
    const options = databaseTls(host);
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.servername, host);
    const roots = tls.getCACertificates?.("default") ?? tls.rootCertificates;
    assert.deepEqual(options.ca.slice(0, -1), roots);
    const cert = new X509Certificate(options.ca.at(-1));
    assert.equal(cert.ca, true);
    assert.equal(cert.verify(cert.publicKey), true);
    assert.equal(
      cert.fingerprint256,
      "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA",
    );
  }
});

test("다른 원격 DB는 기본 인증서 검증을 유지하고 로컬 개발 DB만 예외로 둔다", () => {
  for (const host of [
    "db.example.org",
    "aws-0.pooler.supabase.com.example.org",
    "third.supabase.co",
  ])
    assert.equal(databaseTls(host), "verify-full");
  for (const host of ["localhost", "127.0.0.1"])
    assert.equal(databaseTls(host), false);
});

test("풀러 URI에 sslmode가 있어도 드라이버가 CA와 호스트 검증을 유지한다", async () => {
  const hostname = "aws-1-ap-northeast-2.pooler.supabase.com";
  const ssl = databaseTls(hostname);
  const client = postgres(
    `postgres://${hostname}:6543/postgres?sslmode=require`,
    { ssl },
  );
  try {
    assert.equal(client.options.ssl.rejectUnauthorized, true);
    assert.equal(client.options.ssl.servername, hostname);
    assert.deepEqual(client.options.ssl.ca, ssl.ca);
  } finally {
    await client.end();
  }
});
