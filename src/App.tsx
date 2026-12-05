import { useEffect, useState } from 'react';
import { AdminPanel } from './components/admin/AdminPanel';
import { LandingPageView } from './components/LandingPageView';
import { resolveStaticLandingFallback } from './data/defaultStoreData';
import type { HighlightOffer, LandingPage, PublicPluginConfig } from './types';

function getRoute():
  | { type: 'admin' }
  | { type: 'slug'; slug: string }
  | { type: 'home' } {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/admin') {
    return { type: 'admin' };
  }
  if (pathname.startsWith('/p/')) {
    const slug = decodeURIComponent(pathname.slice(3)).trim();
    if (slug) return { type: 'slug', slug };
  }
  return { type: 'home' };
}

export default function App() {
  const [route, setRoute] = useState(getRoute);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [page, setPage] = useState<LandingPage | null>(null);
  const [plugins, setPlugins] = useState<PublicPluginConfig | null>(null);
  const [highlightOffers, setHighlightOffers] = useState<HighlightOffer[]>([]);

  useEffect(() => {
    const onPopState = () => setRoute(getRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (route.type === 'admin') {
      document.title = 'Admin Studio — Habilux Shop';
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    const endpoint =
      route.type === 'slug'
        ? `/api/public/landing/${encodeURIComponent(route.slug)}`
        : '/api/public/landing';

    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        const contentType = res.headers.get('content-type') || '';
        const isJson = contentType.includes('application/json');
        if (!isJson) {
          throw new Error('BACKEND_UNAVAILABLE');
        }
        if (!res.ok) {
          throw new Error('API_NOT_FOUND');
        }
        return res.json();
      })
      .then(
        (data: {
          page: LandingPage;
          plugins: PublicPluginConfig;
          highlightOffers?: HighlightOffer[];
        }) => {
          if (cancelled) return;
          setPage(data.page);
          setPlugins(data.plugins);
          setHighlightOffers(
            Array.isArray(data.highlightOffers) ? data.highlightOffers : []
          );
          document.title = `${data.page.brandName} — ${data.page.headline}`;
        }
      )
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg !== 'API_NOT_FOUND') {
          const fallback = resolveStaticLandingFallback(
            route.type === 'slug'
              ? { type: 'slug', slug: route.slug }
              : { type: 'home' }
          );
          if (fallback) {
            setPage(fallback.page);
            setPlugins(fallback.plugins);
            setHighlightOffers(fallback.highlightOffers);
            document.title = `${fallback.page.brandName} — ${fallback.page.headline}`;
            return;
          }
        }
        setNotFound(true);
        setPage(null);
        setHighlightOffers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [route]);

  if (route.type === 'admin') {
    return <AdminPanel />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="w-full max-w-2xl space-y-6 animate-pulse">
          <div className="h-8 w-48 mx-auto rounded-lg bg-neutral-200" />
          <div className="h-12 w-full rounded-xl bg-neutral-200" />
          <div className="grid grid-cols-2 gap-4">
            <div className="aspect-[3/4] rounded-2xl bg-neutral-200" />
            <div className="aspect-[3/4] rounded-2xl bg-neutral-200" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !page) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6 text-center font-bengali">
        <div className="max-w-md space-y-4">
          <h1 className="text-2xl font-bold text-neutral-900">
            পেজটি পাওয়া যায়নি
          </h1>
          <p className="text-sm text-neutral-600">
            এই প্রোডাক্টের ল্যান্ডিং পেজটি বর্তমানে সক্রিয় নেই অথবা লিংকটি পরিবর্তিত হয়েছে।
          </p>
          <a
            href="/"
            className="inline-block px-5 py-2.5 rounded-xl bg-neutral-900 text-white text-sm font-semibold"
          >
            হোম পেজে ফিরে যান
          </a>
        </div>
      </div>
    );
  }

  return (
    <LandingPageView
      page={page}
      plugins={plugins}
      highlightOffers={highlightOffers}
    />
  );
}
