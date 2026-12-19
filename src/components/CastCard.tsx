import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { profileUrl } from "../api/images";
import type { CastMember } from "../api/tmdbTypes";
import { useLanguage } from "../context/Language";
import { EASE_OUT } from "../utils/motion";
import TmdbImage from "./TmdbImage";

export default function CastCard({ person, index = 0 }: { person: CastMember; index?: number }) {
  const { copy } = useLanguage();

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT, delay: Math.min(index, 8) * 0.03 }}
      whileHover={{ y: -4, transition: { type: "spring", stiffness: 420, damping: 30 } }}
    >
      <Link to={`/person/${person.id}`} className="group block rounded-lg">
        <TmdbImage
          kind="profile"
          src={profileUrl(person.profile_path)}
          alt={copy.common.photoAlt(person.name)}
          className="rounded-card ring-1 ring-paper/10 transition group-hover:ring-paper/30"
        />
        <p className="mt-2 text-sm font-semibold text-paper">{person.name}</p>
        {person.character && (
          <p className="mt-0.5 line-clamp-2 text-xs text-mist">{copy.common.castAs(person.character)}</p>
        )}
      </Link>
    </motion.li>
  );
}
