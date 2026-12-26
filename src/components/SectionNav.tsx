import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { SPRING_PILL } from "../utils/motion";

interface Item {
  id: string;
  label: string;
}

export default function SectionNav({ items, label, currentId, flushOnMobile = false }: { items: Item[]; label: string; currentId: string; flushOnMobile?: boolean }) {
  return (
    <nav
      aria-label={label}
      className={`glass-strong sticky ${flushOnMobile ? "top-0 sm:top-[5.25rem]" : "top-[5.25rem]"} z-20 border-x-0`}
    >
      <ul className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={`/guide/${item.id}`}
              aria-current={currentId === item.id ? "page" : undefined}
              className={`relative inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors active:scale-[0.98] ${
                currentId === item.id ? "text-paper" : "text-mist hover:bg-white/10 hover:text-paper"
              }`}
            >
              {currentId === item.id && (
                <motion.span
                  layoutId="guide-section-pill"
                  className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
