/**
 * The other person in a discussion or appointment: name and profile picture, so members and their mentors can see
 * each other's photo. Only ever returned on records the viewer is allowed to open.
 */
export const PERSON = { select: { id: true, displayName: true, profile: { select: { avatarUrl: true } } } } as const;
