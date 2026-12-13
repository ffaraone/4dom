import { Avatar, type AvatarProps } from "@/components/base/avatar/avatar";
import { initials } from "@/utils/initials";

/** A user's profile photo (F8.12), or their initials when they have none. */
export function UserAvatar({
  user,
  size = "sm",
  className,
}: {
  user: { name: string; avatar_url?: string | null };
  size?: AvatarProps["size"];
  className?: string;
}) {
  return (
    <Avatar
      // a new photo is a new image: forget that an older one failed to load
      key={user.avatar_url ?? "none"}
      size={size}
      className={className}
      src={user.avatar_url}
      alt={user.name}
      initials={initials(user.name)}
    />
  );
}
