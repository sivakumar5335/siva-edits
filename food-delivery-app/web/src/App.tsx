import { lazy, Suspense, useEffect, useRef } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer, Header } from './components/Header';
import { LocationModal } from './components/LocationModal';
import { Empty, Spinner } from './components/ui';
import { useTitle } from './lib/hooks';
import { useApp } from './state/app';

const HomePage = lazy(() => import('./pages/HomePage'));
const RestaurantPage = lazy(() => import('./pages/RestaurantPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const OrderTrackPage = lazy(() => import('./pages/OrderTrackPage'));
const FavouritesPage = lazy(() => import('./pages/FavouritesPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const AuthPages = lazy(() => import('./pages/AuthPages'));

export const AUTH_PATHS = ['/login', '/signup', '/forgot-password'];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** First visit with no saved location → open the (non-dismissable) location modal, except on auth pages. */
function LocationGate() {
  const { loc, openLocation, closeLocation, locOpen } = useApp();
  const { pathname } = useLocation();
  const onAuth = AUTH_PATHS.includes(pathname);
  const autoOpened = useRef(false);

  useEffect(() => {
    if (onAuth) {
      if (autoOpened.current && !loc && locOpen) {
        autoOpened.current = false;
        closeLocation();
      }
      return;
    }
    if (!loc && !locOpen && !autoOpened.current) {
      autoOpened.current = true;
      openLocation();
    }
  }, [loc, onAuth, locOpen, openLocation, closeLocation]);

  return <LocationModal forced={!loc && !onAuth} />;
}

function NotFound() {
  useTitle('Page not found');
  return (
    <Empty
      emoji="🧭"
      title="Page not found"
      text="The page you're looking for doesn't exist or has moved."
      cta={
        <Link to="/" className="btn-primary">
          Back to home
        </Link>
      }
    />
  );
}

function PageFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-brand">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[2000] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:font-bold focus:shadow">
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/restaurant/:id" element={<RestaurantPage />} />
            <Route path="/restaurant" element={<RestaurantPage />} />
            <Route path="/track" element={<OrderTrackPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/:id" element={<OrderTrackPage />} />
            <Route path="/favourites" element={<FavouritesPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/login" element={<AuthPages mode="login" />} />
            <Route path="/signup" element={<AuthPages mode="signup" />} />
            <Route path="/forgot-password" element={<AuthPages mode="forgot" />} />
            <Route path="/app" element={<Navigate to="/" replace />} />
            <Route path="/app/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <LocationGate />
    </div>
  );
}
