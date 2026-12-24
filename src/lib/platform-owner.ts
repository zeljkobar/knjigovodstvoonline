import "server-only";

// Never derive ownership from a username, request field or role alone.
export function platformOwnerId() {
  return process.env.PLATFORM_ADMIN_ID ??
    (process.env.NODE_ENV === "development" ? process.env.LOCAL_2FA_ADMIN_ID : undefined);
}

export function isPlatformOwner(id: string, agency: string | null) {
  const owner = platformOwnerId();
  return agency === null && !!owner && owner === id;
}
