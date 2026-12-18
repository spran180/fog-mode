import { CognitoJwtVerifier } from "aws-jwt-verify";
import { NextRequest } from "next/server";

const verifier = CognitoJwtVerifier.create({
  userPoolId: process.env.COGNITO_USER_POOL_ID!,
  tokenUse: "access",
  clientId: process.env.COGNITO_APP_CLIENT_ID!,
});

export async function getCognitoSub(request: NextRequest) {
  const auth = request.headers.get("authorization");

  if (!auth?.startsWith("Bearer ")) {
    throw new Error("Unauthorized");
  }

  const token = auth.substring(7);
  const payload = await verifier.verify(token);

  return payload.sub;
}