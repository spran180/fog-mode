import NextAuth from "next-auth";
import Cognito from "next-auth/providers/cognito";
import { Session } from "node:inspector";

export const {handlers, auth, signIn, signOut} = NextAuth({
    providers: [Cognito({
        checks: ["pkce", "state", "nonce"],
        authorization: {
            params: {
                identity_provider: "Google",
                scope: "openid profile email",
                prompt: "select_account",
            }
        }}
    )],
    callbacks: {
        async jwt({token, account}) {
            if(account) {
                token.accessToken = account.access_token;
                token.idToken = account.id_token;
            }

            return token;
        },
        async session({session, token}) {
            return {
                ...session,
                accessToken: token.accessToken,
                idToken: token.idToken,
            }
        }
    }
});