import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function Footer() {
  const location = useLocation();
  // Keep chat view full-height without a competing footer
  if (location.pathname.startsWith('/chat')) {
    return null;
  }

  return (
    <footer className="border-t border-gray-200/70 bg-white mt-12">
      <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-500">
        <div className="flex items-center gap-2 font-semibold text-gray-700">
          <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>© {new Date().getFullYear()} oOMCMOo Digital</span>
        </div>

        <nav aria-label="Legal and safety links" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-semibold">
          <Link to="/terms" className="hover:text-indigo-600 transition-colors">
            Terms
          </Link>
          <Link to="/privacy" className="hover:text-indigo-600 transition-colors">
            Privacy
          </Link>
          <Link to="/prohibited-items" className="hover:text-indigo-600 transition-colors">
            Prohibited Items
          </Link>
          <a href="mailto:oomcmoo@gmail.com" className="hover:text-indigo-600 transition-colors">
            Report Abuse / DMCA
          </a>
        </nav>
      </div>
    </footer>
  );
}
