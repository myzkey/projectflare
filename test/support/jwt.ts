/** One part of a JWT: the JSON of `value`, base64url. */
export const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** A new RSA key for RS256 tokens: its public JWK under `kid`, and tokens signed with it. */
export async function rsaSigner(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  /** The token of "<header>.<payload>" as given, whatever the two parts say. */
  const signParts = async (unsigned: string) => {
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      pair.privateKey,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  };
  /** A token with these claims, naming this key unless another header is given. */
  const sign = (claims: Record<string, unknown>, header: Record<string, unknown> = { alg: "RS256", kid }) =>
    signParts(`${encode(header)}.${encode(claims)}`);
  return { jwk, sign, signParts };
}
