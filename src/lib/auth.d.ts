export declare const AUTH_STORAGE_KEY: string;
export declare const AUTH_HASH_HEX: string;
export declare function sha256Hex(text: string): string;
export declare function verifyCredentials(username: string, password: string): boolean;
export declare function sanitizeNextPath(raw: string | null | undefined, base?: string): string;
export declare function isAuthenticated(localStore?: Storage, sessionStore?: Storage): boolean;
export declare function saveAuth(remember?: boolean, localStore?: Storage, sessionStore?: Storage): void;
export declare function clearAuth(localStore?: Storage, sessionStore?: Storage): void;
