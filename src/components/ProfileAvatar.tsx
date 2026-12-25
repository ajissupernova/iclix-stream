import { useEffect, useState } from "react";
import type { Profile } from "../utils/profiles";

type AvatarProfile = Pick<Profile, "name" | "avatarUrl" | "background">;

const SIZES = {
  nav: { box: "h-6 w-6 rounded-full text-[11px] ring-1 ring-white/25", pixels: 24 },
  small: { box: "h-12 w-12 rounded-xl text-3xl", pixels: 48 },
  large: { box: "h-28 w-28 rounded-xl text-3xl sm:h-36 sm:w-36", pixels: 144 },
} as const;

export default function ProfileAvatar({
  profile,
  size = "large",
}: {
  profile: AvatarProfile;
  size?: keyof typeof SIZES;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [profile.avatarUrl]);
  const { box, pixels } = SIZES[size];
  const initial = profile.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      className={`${box} grid shrink-0 place-items-center overflow-hidden bg-panel font-bold leading-none`}
      style={{ background: profile.background }}
    >
      {profile.avatarUrl && !failed ? (
        <img
          src={profile.avatarUrl}
          alt=""
          width={pixels}
          height={pixels}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true" className="grid h-full w-full place-items-center bg-night/35">
          {initial}
        </span>
      )}
    </span>
  );
}
