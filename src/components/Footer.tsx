import { Link } from "react-router-dom";
import { useLanguage } from "../context/Language";

export default function Footer() {
  const { copy } = useLanguage();

  return (
    <footer className="mobile-nav-clearance glass-soft mt-16 border-x-0 border-b-0">
      <div className="page-container grid grid-cols-1 gap-6 py-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10">
        <div className="max-w-sm">
          <img src="/brand/logoiclix.webp" alt="iClix" className="h-6 w-auto" />
          <p className="mt-2 text-sm leading-relaxed text-mist">{copy.footer.tagline}</p>
        </div>
        <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-6 sm:gap-10">
          <div>
            <h2 className="text-sm font-semibold text-paper">Explore</h2>
            <ul className="mt-1">
              <li>
                <Link to="/guide" className="inline-flex min-h-11 items-center text-sm text-mist transition hover:text-paper active:text-paper">
                  Guide
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-paper">Legal</h2>
            <ul className="mt-1">
              <li>
                <Link to="/privacy-policy" className="inline-flex min-h-11 items-center text-sm text-mist transition hover:text-paper active:text-paper">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms-of-use" className="inline-flex min-h-11 items-center text-sm text-mist transition hover:text-paper active:text-paper">
                  Terms of Use
                </Link>
              </li>
            </ul>
          </div>
        </nav>
      </div>
    </footer>
  );
}
