import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  createDirectAuthMockHandler,
  type DirectAuthMockOptions,
  type StoredMockCognitoUser,
} from './mock-cognito-direct.fixture';

type Attribute = { Name: string; Value: string };
type StoredUser = StoredMockCognitoUser;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  errorType?: string,
) {
  res.writeHead(status, {
    'Content-Type': 'application/x-amz-json-1.1',
    ...(errorType ? { 'x-amzn-errortype': errorType } : {}),
  });
  res.end(JSON.stringify(body));
}

export async function startMockCognitoIdp(
  expectedPoolId: string,
  directOptions?: DirectAuthMockOptions,
) {
  const byUsername = new Map<string, StoredUser>();
  const byEmail = new Map<string, StoredUser>();
  const subjectOverrides = new Map<string, string>();
  const usernameOverrides = new Map<string, string>();
  const messages: string[] = [];
  const operations: string[] = [];
  const direct = directOptions
    ? createDirectAuthMockHandler(byEmail, directOptions, sendJson)
    : null;

  const server = createServer((req, res) => {
    void (async () => {
      const target = req.headers['x-amz-target'];
      const op = typeof target === 'string' ? target.split('.').pop() : '';
      const payload = JSON.parse((await readBody(req)) || '{}') as {
        UserPoolId?: string;
        Username?: string;
        MessageAction?: string;
        ForceAliasCreation?: boolean;
        UserAttributes?: Attribute[];
      } & Record<string, unknown>;
      if (op && direct?.handle(op, payload, res)) {
        return;
      }
      if (payload.UserPoolId !== expectedPoolId) {
        sendJson(
          res,
          400,
          { __type: 'ResourceNotFoundException', message: 'Wrong pool' },
          'ResourceNotFoundException',
        );
        return;
      }
      const username = payload.Username ?? '';
      if (op === 'AdminGetUser') {
        const user =
          byUsername.get(username) ?? byEmail.get(username.toLowerCase());
        if (!user) {
          sendJson(
            res,
            400,
            {
              __type: 'UserNotFoundException',
              message: 'User does not exist.',
            },
            'UserNotFoundException',
          );
          return;
        }
        sendJson(res, 200, {
          Username: user.username,
          UserAttributes: user.attributes,
          UserStatus: user.status,
        });
        return;
      }
      if (op === 'AdminCreateUser') {
        if (!username.includes('@')) {
          sendJson(
            res,
            400,
            {
              __type: 'InvalidParameterException',
              message: 'Username should be an email.',
            },
            'InvalidParameterException',
          );
          return;
        }
        if (payload.ForceAliasCreation !== false) {
          sendJson(
            res,
            400,
            {
              __type: 'InvalidParameterException',
              message: 'ForceAliasCreation must be false.',
            },
            'InvalidParameterException',
          );
          return;
        }
        const key = username.toLowerCase();
        if (payload.MessageAction === 'SUPPRESS') {
          if (byEmail.has(key)) {
            sendJson(
              res,
              400,
              { __type: 'UsernameExistsException', message: 'User exists.' },
              'UsernameExistsException',
            );
            return;
          }
          const sub = subjectOverrides.get(key) ?? randomUUID();
          const storedUsername = usernameOverrides.get(key) ?? sub;
          const attrs = [
            ...(payload.UserAttributes ?? []),
            { Name: 'sub', Value: sub },
          ];
          const user: StoredUser = {
            username: storedUsername,
            sub,
            email: key,
            attributes: attrs,
            status: 'FORCE_CHANGE_PASSWORD',
          };
          byUsername.set(storedUsername, user);
          byEmail.set(key, user);
          messages.push('SUPPRESS');
          sendJson(res, 200, {
            User: {
              Username: user.username,
              Attributes: user.attributes,
              UserStatus: user.status,
            },
          });
          return;
        }
        if (payload.MessageAction === 'RESEND') {
          if (!byEmail.has(key)) {
            sendJson(
              res,
              400,
              { __type: 'UserNotFoundException', message: 'User missing.' },
              'UserNotFoundException',
            );
            return;
          }
          messages.push('RESEND');
          sendJson(res, 200, {});
          return;
        }
      }
      const actionMap: Record<string, string> = {
        AdminDisableUser: 'disable',
        AdminEnableUser: 'enable',
        AdminResetUserPassword: 'reset-password',
      };
      if (op && actionMap[op]) {
        const user =
          byUsername.get(username) ?? byEmail.get(username.toLowerCase());
        if (!user) {
          sendJson(
            res,
            400,
            { __type: 'UserNotFoundException', message: 'User missing.' },
            'UserNotFoundException',
          );
          return;
        }
        operations.push(actionMap[op]);
        sendJson(res, 200, {});
        return;
      }
      sendJson(
        res,
        400,
        {
          __type: 'InvalidParameterException',
          message: `Unsupported op ${op}`,
        },
        'InvalidParameterException',
      );
    })();
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Mock Cognito IdP failed to listen.');
  return {
    origin: `http://127.0.0.1:${address.port}`,
    messages,
    operations,
    setSubjectOverride(email: string, sub: string) {
      subjectOverrides.set(email.trim().toLowerCase(), sub);
    },
    getSubject(email: string) {
      return byEmail.get(email.trim().toLowerCase())?.sub;
    },
    confirmUser(email: string) {
      const stored = byEmail.get(email.trim().toLowerCase());
      if (!stored) throw new Error(`Missing mock Cognito user for ${email}.`);
      stored.status = 'CONFIRMED';
      return stored.sub;
    },
    setTempPassword(email: string, password: string) {
      direct?.setPassword(email, password);
    },
    setBypassMfa(email: string) {
      direct?.setBypassMfa(email);
    },
    setRotateRefreshTokens(rotate: boolean) {
      direct?.setRotateRefreshTokens(rotate);
    },
    setUsernameOverride(email: string, customUsername: string) {
      const normalized = email.trim().toLowerCase();
      usernameOverrides.set(normalized, customUsername);
      const existing = byEmail.get(normalized);
      if (existing) {
        byUsername.delete(existing.username);
        existing.username = customUsername;
        byUsername.set(customUsername, existing);
      }
    },
    directRevokedCount() {
      return direct?.revokedCount() ?? 0;
    },
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    },
  };
}
