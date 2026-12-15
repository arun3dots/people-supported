import { createHmac, randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';

export interface StoredMockCognitoUser {
  username: string;
  sub: string;
  email: string;
  attributes: Array<{ Name: string; Value: string }>;
  status: string;
}

export interface DirectAuthMockOptions {
  clientId: string;
  clientSecret: string;
  validTotpCode?: string;
  signDirectTokens: (input: {
    sub: string;
    username?: string;
    email: string;
    clientId: string;
    includeMfaClaims: boolean;
  }) => { IdToken: string; AccessToken: string };
}

function secretHash(username: string, clientId: string, clientSecret: string) {
  return createHmac('sha256', clientSecret)
    .update(`${username}${clientId}`, 'utf8')
    .digest('base64');
}

function asStr(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function createDirectAuthMockHandler(
  byEmail: Map<string, StoredMockCognitoUser>,
  options: DirectAuthMockOptions,
  sendJson: (
    res: ServerResponse,
    status: number,
    body: unknown,
    errorType?: string,
  ) => void,
) {
  const passwords = new Map<string, string>();
  const mfaEnabled = new Set<string>();
  const bypassMfaEmails = new Set<string>();
  const resetCodes = new Map<string, string>();
  const directRefreshTokens = new Map<
    string,
    { email: string; username: string; sub: string; clientId: string }
  >();
  let rotateRefreshTokens = true;
  const sessions = new Map<
    string,
    {
      email: string;
      username: string;
      sub: string;
      clientId: string;
      challengeName: string;
      totpVerified?: boolean;
    }
  >();
  let directRevokedCount = 0;
  const totpCode = options.validTotpCode ?? '123456';

  function mintTokens(
    user: StoredMockCognitoUser,
    clientId: string,
    includeMfaClaims: boolean,
    emitRefreshToken = true,
  ) {
    const signed = options.signDirectTokens({
      sub: user.sub,
      username: user.username,
      email: user.email,
      clientId,
      includeMfaClaims,
    });
    if (!emitRefreshToken) {
      return { AuthenticationResult: signed };
    }
    const RefreshToken = randomUUID();
    directRefreshTokens.set(RefreshToken, {
      email: user.email,
      username: user.username,
      sub: user.sub,
      clientId,
    });
    return { AuthenticationResult: { ...signed, RefreshToken } };
  }

  function nextChallenge(
    user: StoredMockCognitoUser,
    clientId: string,
    res: ServerResponse,
  ) {
    if (bypassMfaEmails.has(user.email)) {
      sendJson(res, 200, mintTokens(user, clientId, false));
      return;
    }
    const ChallengeName =
      user.status === 'FORCE_CHANGE_PASSWORD'
        ? 'NEW_PASSWORD_REQUIRED'
        : mfaEnabled.has(user.email)
          ? 'SOFTWARE_TOKEN_MFA'
          : 'MFA_SETUP';
    const Session = randomUUID();
    sessions.set(Session, {
      email: user.email,
      username: user.username,
      sub: user.sub,
      clientId,
      challengeName: ChallengeName,
    });
    sendJson(res, 200, {
      ChallengeName,
      Session,
      ChallengeParameters: { USER_ID_FOR_SRP: user.username },
    });
  }

  function reject(
    res: ServerResponse,
    errorType: string,
    message: string,
  ): true {
    sendJson(res, 400, { __type: errorType, message }, errorType);
    return true;
  }

  return {
    setPassword(email: string, password: string) {
      passwords.set(email.trim().toLowerCase(), password);
    },
    setBypassMfa(email: string) {
      bypassMfaEmails.add(email.trim().toLowerCase());
    },
    setRotateRefreshTokens(rotate: boolean) {
      rotateRefreshTokens = rotate;
    },
    revokedCount: () => directRevokedCount,
    handle(
      op: string,
      payload: Record<string, unknown>,
      res: ServerResponse,
    ): boolean {
      const clientId = asStr(payload.ClientId);
      if (op === 'RevokeToken') {
        if (directRefreshTokens.delete(asStr(payload.Token)))
          directRevokedCount++;
        sendJson(res, 200, {});
        return true;
      }
      if (op === 'AssociateSoftwareToken') {
        const sessionId = asStr(payload.Session);
        if (!sessions.has(sessionId)) {
          return reject(res, 'NotAuthorizedException', 'Invalid session.');
        }
        sendJson(res, 200, {
          SecretCode: 'JBSWY3DPEHPK3PXP',
          Session: sessionId,
        });
        return true;
      }
      if (op === 'VerifySoftwareToken') {
        const sessionId = asStr(payload.Session);
        const sess = sessions.get(sessionId);
        if (!sess || asStr(payload.UserCode) !== totpCode) {
          return reject(res, 'CodeMismatchException', 'Invalid code.');
        }
        sess.totpVerified = true;
        sendJson(res, 200, { Status: 'SUCCESS', Session: sessionId });
        return true;
      }
      if (op === 'InitiateAuth') {
        const params = (payload.AuthParameters ?? {}) as Record<string, string>;
        if (payload.AuthFlow === 'REFRESH_TOKEN_AUTH') {
          const rec = directRefreshTokens.get(params.REFRESH_TOKEN ?? '');
          if (
            !rec ||
            clientId !== options.clientId ||
            params.SECRET_HASH !==
              secretHash(rec.username, clientId, options.clientSecret)
          ) {
            return reject(res, 'NotAuthorizedException', 'Invalid refresh.');
          }
          if (rotateRefreshTokens) {
            directRefreshTokens.delete(params.REFRESH_TOKEN ?? '');
          }
          const user = byEmail.get(rec.email);
          if (!user)
            return reject(res, 'NotAuthorizedException', 'Invalid user.');
          sendJson(
            res,
            200,
            mintTokens(user, clientId, false, rotateRefreshTokens),
          );
          return true;
        }
        const email = asStr(params.USERNAME).trim().toLowerCase();
        const user = byEmail.get(email);
        if (
          !user ||
          clientId !== options.clientId ||
          params.SECRET_HASH !==
            secretHash(email, clientId, options.clientSecret) ||
          passwords.get(email) !== params.PASSWORD
        ) {
          return reject(
            res,
            'NotAuthorizedException',
            'Incorrect username or password.',
          );
        }
        nextChallenge(user, clientId, res);
        return true;
      }
      if (op === 'RespondToAuthChallenge') {
        const sessionId = asStr(payload.Session);
        const sess = sessions.get(sessionId);
        const responses = (payload.ChallengeResponses ?? {}) as Record<
          string,
          string
        >;
        if (
          !sess ||
          sess.challengeName !== payload.ChallengeName ||
          responses.SECRET_HASH !==
            secretHash(sess.username, clientId, options.clientSecret)
        ) {
          return reject(
            res,
            'NotAuthorizedException',
            'Invalid challenge session.',
          );
        }
        const user = byEmail.get(sess.email)!;
        if (sess.challengeName === 'NEW_PASSWORD_REQUIRED') {
          sessions.delete(sessionId);
          passwords.set(user.email, asStr(responses.NEW_PASSWORD));
          user.status = 'CONFIRMED';
          nextChallenge(user, clientId, res);
          return true;
        }
        if (sess.challengeName === 'MFA_SETUP') {
          if (!sess.totpVerified) {
            return reject(res, 'NotAuthorizedException', 'TOTP not verified.');
          }
          sessions.delete(sessionId);
          mfaEnabled.add(user.email);
          sendJson(res, 200, mintTokens(user, clientId, true));
          return true;
        }
        if (sess.challengeName === 'SOFTWARE_TOKEN_MFA') {
          if (responses.SOFTWARE_TOKEN_MFA_CODE !== totpCode) {
            return reject(res, 'CodeMismatchException', 'Wrong TOTP code.');
          }
          sessions.delete(sessionId);
          sendJson(res, 200, mintTokens(user, clientId, true));
          return true;
        }
        return true;
      }
      if (op === 'ForgotPassword') {
        const email = asStr(payload.Username).trim().toLowerCase();
        if (
          clientId !== options.clientId ||
          payload.SecretHash !==
            secretHash(email, clientId, options.clientSecret)
        ) {
          return reject(res, 'NotAuthorizedException', 'Invalid secret hash.');
        }
        if (!byEmail.has(email)) {
          return reject(res, 'UserNotFoundException', 'User missing.');
        }
        resetCodes.set(email, '654321');
        sendJson(res, 200, {});
        return true;
      }
      if (op === 'ConfirmForgotPassword') {
        const email = asStr(payload.Username).trim().toLowerCase();
        if (resetCodes.get(email) !== payload.ConfirmationCode) {
          return reject(res, 'CodeMismatchException', 'Invalid reset code.');
        }
        resetCodes.delete(email);
        passwords.set(email, asStr(payload.Password));
        const user = byEmail.get(email);
        if (user) user.status = 'CONFIRMED';
        sendJson(res, 200, {});
        return true;
      }
      return false;
    },
  };
}
