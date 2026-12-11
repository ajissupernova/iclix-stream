import { Link } from "react-router-dom";

interface Item {
  id: string;
  label: string;
}

export default function SectionNav({ items, label, currentId, flushOnMobile = false }: { items: Item[]; label: string; currentId: string; flushOnMobile?: boolean }) {
  return (
    <nav
      aria-label={label}
      className={`sticky ${flushOnMobile ? "top-0 sm:top-[5.25rem]" : "top-[5.25rem]"} z-20 border-y border-line bg-night/95 backdrop-blur`}
    >
      <ul className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={`/panduan/${item.id}`}
              aria-current={currentId === item.id ? "page" : undefined}
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition active:scale-[0.98] ${
                currentId === item.id ? "bg-haze text-paper" : "text-mist hover:bg-panel hover:text-paper"
              }`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
