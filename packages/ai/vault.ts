import { execFile } from "node:child_process";
let unwrapped: Buffer | undefined;
export function credentialKey() {
  return (
    unwrapped ||
    Buffer.from(
      process.env.NODE_ENV === "production"
        ? ""
        : process.env.CREDENTIAL_KEY || "",
      "base64",
    )
  );
}
export function vaultReady() {
  return credentialKey().length === 32;
}
export async function initializeVault() {
  if (!process.env.CREDENTIAL_KEY_CIPHERTEXT) return;
  if (!process.env.AWS_KMS_KEY_ID)
    throw Error("AWS_KMS_KEY_ID is required for the encrypted credential key");
  const blob = Buffer.from(process.env.CREDENTIAL_KEY_CIPHERTEXT, "base64");
  const value = await new Promise<string>((ok, bad) => {
    const child = execFile(
      "aws",
      [
        "kms",
        "decrypt",
        "--key-id",
        process.env.AWS_KMS_KEY_ID!,
        "--ciphertext-blob",
        "fileb:///dev/stdin",
        "--query",
        "Plaintext",
        "--output",
        "text",
      ],
      { timeout: 12000, maxBuffer: 8192 },
      (err, stdout) =>
        err
          ? bad(Error("Unable to unwrap the credential key with KMS"))
          : ok(stdout.trim()),
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(blob);
  });
  unwrapped = Buffer.from(value, "base64");
  if (unwrapped.length !== 32) throw Error("Invalid AES-256 key length");
}
