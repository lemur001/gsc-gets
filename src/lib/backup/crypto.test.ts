import assert from "node:assert/strict";
import test from "node:test";
import { opensslEncrypt, opensslDecrypt } from "./crypto";

test("roundtrip returns the plaintext", () => {
  const plain = Buffer.from("GSC Gets backup roundtrip\n\0binary\u0000ok", "utf8");
  const sealed = opensslEncrypt(plain, "correct horse battery staple");
  assert.ok(sealed.length > plain.length);
  assert.deepEqual(opensslDecrypt(sealed, "correct horse battery staple"), plain);
});

test("output is an openssl Salted__ envelope with a fresh salt per call", () => {
  const a = opensslEncrypt(Buffer.from("x"), "pass-12345678");
  const b = opensslEncrypt(Buffer.from("x"), "pass-12345678");
  assert.equal(a.subarray(0, 8).toString("latin1"), "Salted__");
  assert.equal(b.subarray(0, 8).toString("latin1"), "Salted__");
  assert.notDeepEqual(a.subarray(8, 16), b.subarray(8, 16), "salt must be random per file");
  assert.notDeepEqual(a, b);
});

test("wrong passphrase fails rather than producing garbage", () => {
  const sealed = opensslEncrypt(Buffer.from("secret"), "right-passphrase");
  assert.throws(() => opensslDecrypt(sealed, "wrong-passphrase"));
});

test("non-envelope input is rejected, not decrypted", () => {
  assert.throws(() => opensslDecrypt(Buffer.from("not an envelope at all…"), "p"));
  assert.throws(() => opensslDecrypt(Buffer.alloc(4), "p"));
});

// Pinned vector produced by real OpenSSL 3.5.5:
//   openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt \
//     -in <"GSC Gets backup crypto test vector 42\n"> -pass pass:test-passphrase-123
// If this ever fails, Node's parameters drifted from the decrypt command in the README —
// that is a compatibility break, not a flaky test.
const OPENSSL_VECTOR = Buffer.from([
  83, 97, 108, 116, 101, 100, 95, 95, 246, 60, 145, 62, 178, 83, 174, 219,
  161, 170, 76, 163, 248, 218, 248, 252, 73, 193, 109, 155, 205, 9, 31, 171,
  167, 146, 61, 134, 200, 186, 170, 84, 135, 70, 24, 147, 112, 61, 216, 54,
  52, 209, 73, 217, 163, 47, 46, 127, 164, 220, 90, 59, 151, 13, 253, 91,
]);

test("decrypts a file produced by the openssl CLI (README restore command)", () => {
  assert.equal(
    opensslDecrypt(OPENSSL_VECTOR, "test-passphrase-123").toString("utf8"),
    "GSC Gets backup crypto test vector 42\n",
  );
});
