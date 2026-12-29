'use client';

import React, { useState, useEffect, useRef, useMemo, FC, useCallback } from 'react';
import {
  ChevronDown,
  Search,
  ShoppingCart,
  X,
  Landmark,
  Ticket,
  Star,
  Heart,
  Zap,
  Menu,
  User,
  LogOut,
  Calendar,
  Compass
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import type { TripKind } from '@/components/search/TripKinds';
import { Link } from '@/i18n/navigation';
import { useCart } from '@/hooks/useCart';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import CurrencyLanguageSwitcher from '@/components/shared/CurrencyLanguageSwitcher';
import AuthModal from '@/components/AuthModal';
import HeaderSearch from '@/components/search/HeaderSearch';
import useOnClickOutside from '@/hooks/useOnClickOutside';
import { useEarlyTap } from '@/hooks/useEarlyTap';
import { Destination, Category } from '@/types';
import { useWishlist } from '@/contexts/WishlistContext';
import { useTranslations } from 'next-intl';
import { useLocale } from 'next-intl';
import {
  getTenantCategoryHref,
  getTenantDestinationHref,
  hasTenantScopedNavigationContent,
  tenantMegaMenuCategories,
  tenantMegaMenuDestinations,
} from '@/lib/tenantNavigation';
import ThemeToggle from '@/components/ThemeToggle';
import { customerAccountsEnabled } from '@/lib/auth/customerAccounts';
import { safeLocalStorage } from '@/lib/browserStorage';

// =================================================================
// --- HELPER HOOKS & DATA ---
// =================================================================
const useRecentSearches = (storageKey = 'recentTravelSearches') => {
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  useEffect(() => {
    try {
      const storedItems = safeLocalStorage.getItem(storageKey);
      if (storedItems) setRecentSearches(JSON.parse(storedItems));
    } catch (error) {
      console.error('Failed to load recent searches', error);
    }
  }, [storageKey]);

  const addSearchTerm = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setRecentSearches(prev => {
      const newSearches = [trimmed, ...prev.filter(s => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 5);
      try {
        safeLocalStorage.setItem(storageKey, JSON.stringify(newSearches));
      } catch (error) {
        console.error('Failed to save recent searches', error);
      }
      return newSearches;
    });
  };

  const removeSearchTerm = (term: string) => {
    setRecentSearches(prev => {
      const newSearches = prev.filter(s => s.toLowerCase() !== term.toLowerCase());
      try {
        safeLocalStorage.setItem(storageKey, JSON.stringify(newSearches));
      } catch (error) {
        console.error('Failed to save recent searches', error);
      }
      return newSearches;
    });
  };

  return { recentSearches, addSearchTerm, removeSearchTerm };
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const usePopularSearches = () => useMemo(() => ['LIGHT FESTIVAL', 'MUSEUM', 'CANAL CRUISE'], []);

/** Sliding suggestions for placeholder */
const SEARCH_SUGGESTIONS = [
  'Where are you going?',
  'Find museums near you',
  'Discover food tours',
  'Book canal cruises',
  'Explore art galleries',
  'City passes & tickets',
  'Weekend getaways',
  'Cultural experiences'
];

/** Hide header when scrolling down */
function useScrollDirection() {
  const [isVisible, setIsVisible] = useState(true);
  const [scrollY, setScrollY] = useState(0);
  useEffect(() => {
    let lastScrollY = typeof window !== 'undefined' ? window.pageYOffset : 0;
    const updateScroll = () => {
      const currentScrollY = window.pageYOffset;
      setIsVisible(lastScrollY > currentScrollY || currentScrollY < 100);
      setScrollY(currentScrollY);
      lastScrollY = currentScrollY;
    };
    window.addEventListener('scroll', updateScroll, { passive: true });
    return () => window.removeEventListener('scroll', updateScroll);
  }, []);
  return { scrollY, isVisible };
}

const useSlidingText = (texts: string[], interval = 3000) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCurrentIndex(prev => (prev + 1) % texts.length), interval);
    return () => clearInterval(timer);
  }, [texts.length, interval]);
  return texts[currentIndex];
};

// =================================================================
// --- SUB-COMPONENTS ---
// =================================================================
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const SearchSuggestion: FC<{
  term: string;
  icon: React.ElementType;
  onSelect: (term: string) => void;
  onRemove?: (term: string) => void;
}> = React.memo(({ term, icon: Icon, onSelect, onRemove }) => {
  const ui = useTranslations('ui');
  return (
  <div className="group relative">
    <button
      onClick={() => onSelect(term)}
      className="flex items-center gap-3 ps-4 pe-5 py-2 bg-slate-100 text-slate-700 rounded-full transition-all hover:bg-slate-200 hover:shadow-md group-hover:pe-10"
    >
      <Icon className="h-5 w-5 text-slate-500 group-hover:text-[var(--primary-color)] transition-colors" />
      <span className="font-medium">{term}</span>
    </button>
    {onRemove && (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onRemove(term);
        }}
        className="absolute end-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-500 opacity-0 group-hover:opacity-100 hover:bg-slate-300"
        aria-label={ui('removeTerm', { term })}
      >
        <X size={14} />
      </button>
    )}
  </div>
  );
});

// --- MEGA MENU ---
// =================================================================
const MegaMenu: FC<{ isOpen: boolean; onClose: () => void; destinations: Destination[]; categories: Category[]; tenantId?: string }> = React.memo(({ isOpen, onClose, destinations, categories, tenantId }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const t = useTranslations();
  useOnClickOutside(menuRef, onClose);

  // Use tenant-specific defaults if available
  const tenantDestinations = tenantId ? tenantMegaMenuDestinations[tenantId] : null;
  const tenantCategories = tenantId ? tenantMegaMenuCategories[tenantId] : null;
  
  // Check if destinations are tenant-specific or from default
  const hasTenantSpecificDest = hasTenantScopedNavigationContent(destinations as any, tenantId);
  const effectiveDestinations = (hasTenantSpecificDest || !tenantDestinations) 
    ? destinations 
    : tenantDestinations.map((d, i) => ({ ...d, _id: `tenant-dest-${i}` }));
  
  const hasTenantSpecificCat = hasTenantScopedNavigationContent(categories as any, tenantId);
  const effectiveCategories = (hasTenantSpecificCat || !tenantCategories)
    ? categories
    : tenantCategories.map((c, i) => ({ ...c, _id: `tenant-cat-${i}` }));

  const activityIcons: { [key: string]: React.ElementType } = {
    attractions: Landmark,
    museums: Landmark,
    'canal-cruises': Ticket,
    'city-passes': Ticket,
    'hop-on-hop-off': Ticket,
    'bike-tours': Ticket,
    'day-trips': Star,
    'combi-tickets': Star,
    'food-tours': Star,
    'speedboat-tours': Zap,
    'island-hopping': Compass,
    'snorkeling': Compass,
    'dolphin-watching': Heart,
    'sunset-cruises': Star,
    'glass-bottom-boat': Ticket,
    'fishing': Ticket,
    'private-charters': Star,
    'diving': Compass,
    'desert-safari': Zap,
    'quad-biking': Zap,
    'boat-trips': Ticket,
    'camel-riding': Ticket,
    'water-sports': Zap,
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.3, ease: 'easeInOut' }}
          className="absolute top-full start-0 end-0 shadow-2xl z-20 border-t bg-white text-black"
          onMouseLeave={onClose}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 relative z-10">
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-8">
              <div className="md:col-span-2">
                <h3 className="text-sm font-bold uppercase tracking-wider mb-4 text-gray-500">
                  {t('header.destinations')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {effectiveDestinations.slice(0, 6).map((dest: any) => (
                    <Link key={dest._id} href={getTenantDestinationHref(dest)} className="group block">
                      <div className="aspect-square w-full rounded-lg overflow-hidden relative bg-slate-200">
                        <Image 
                          src={dest.image} 
                          alt={dest.name} 
                          fill 
                          sizes="(max-width: 768px) 50vw, 33vw" 
                          className="object-cover transition-transform duration-300 group-hover:scale-110" 
                        />
                        <div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-colors" />
                      </div>
                      <h4 className="mt-2 font-bold text-gray-900 group-hover:text-[var(--primary-color)]">
                        {dest.name.toUpperCase()}
                      </h4>
                      <p className="text-xs text-gray-500">
                        {dest.country || ''}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-4 text-gray-500">
                  {t('header.activities')}
                </h3>
                <ul className="space-y-3">
                  {effectiveCategories.slice(0, 9).map((activity: any) => {
                    const Icon = activityIcons[activity.slug] || Ticket;
                    return (
                      <li key={activity._id}>
                        <Link 
                          href={getTenantCategoryHref(activity)}
                          className="flex items-center gap-3 group text-gray-700 hover:text-[var(--primary-color)]"
                        >
                          <Icon 
                            size={20} 
                            className="text-gray-400 group-hover:text-[var(--primary-color)]"
                          />
                          <span className="font-semibold">{activity.name}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="rounded-lg p-6 flex flex-col justify-center items-center text-center bg-gray-50">
                <Star size={32} className="text-yellow-500 mb-2" />
                <h3 className="font-bold text-lg text-gray-800">{t('header.specialOffers')}</h3>
                <p className="text-sm text-gray-600 my-2">{t('offers.save')}</p>
                <Link href="/search" className="mt-2 text-white font-bold py-2 px-4 rounded-full text-sm" style={{ background: 'var(--gradient-primary)' }}>{t('header.deals')}</Link>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
MegaMenu.displayName = 'MegaMenu';

// =================================================================
// --- USER MENU ---
// =================================================================
const UserMenu: FC<{ user: any; onLogout: () => void }> = ({ user, onLogout }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = useTranslations();
  const userImage = user.picture || user.photoURL;

  useOnClickOutside(menuRef, () => setIsOpen(false));

  return (
    <div className="relative" ref={menuRef}>
      <button onClick={() => setIsOpen(!isOpen)} className="flex items-center gap-2 p-2 rounded-full hover:bg-slate-100 transition-colors">
        {userImage ? (
          <Image src={userImage} alt={user.name} width={32} height={32} className="rounded-full" />
        ) : (
          <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'var(--gradient-primary)' }}>
            <span className="text-white text-sm font-bold uppercase">
              {(user.name || user.firstName || 'U')[0]}
            </span>
          </div>
        )}
        <ChevronDown size={16} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="absolute end-0 top-full mt-2 w-64 bg-white rounded-lg shadow-lg border py-2 z-50">
            <div className="px-4 py-3 border-b">
              <p className="font-medium text-slate-900">{user.name}</p>
              <p className="text-sm text-slate-500">{user.email}</p>
            </div>

            <div className="py-2">
              <Link href="/user/profile" className="flex items-center gap-3 px-4 py-2 text-slate-700 hover:bg-slate-50 transition-colors"><User size={16} /><span>{t('header.myProfile')}</span></Link>
              <Link href="/user/bookings" className="flex items-center gap-3 px-4 py-2 text-slate-700 hover:bg-slate-50 transition-colors"><Calendar size={16} /><span>{t('header.myBookings')}</span></Link>
              <Link href="/user/favorites" className="flex items-center gap-3 px-4 py-2 text-slate-700 hover:bg-slate-50 transition-colors"><Heart size={16} /><span>{t('header.favorites')}</span></Link>
            </div>

            <div className="border-t py-2">
              <button onClick={onLogout} className="flex items-center gap-3 px-4 py-2 text-red-600 hover:bg-red-50 transition-colors w-full text-start">
                <LogOut size={16} />
                <span>{t('header.signOut')}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// =================================================================
// --- MOBILE MENU ---
// =================================================================
const MobileMenu: FC<{
  isOpen: boolean;
  onClose: () => void;
  onOpenSearch: () => void;
  onOpenAuth: (state: 'login' | 'signup') => void;
  destinations: Destination[];
  categories: Category[];
  tenantId?: string;
}> = React.memo(({ isOpen, onClose, onOpenSearch, onOpenAuth: _onOpenAuth, destinations, categories, tenantId }) => {
  const ui = useTranslations('ui');
  const menuRef = useRef<HTMLDivElement>(null);
  const { user, logout } = useAuth();
  const t = useTranslations();
  const { getLogo, getSiteName } = useTenant();
  const userImage = user?.picture || user?.photoURL;

  // Use tenant-specific defaults if available
  const tenantDestinations = tenantId ? tenantMegaMenuDestinations[tenantId] : null;
  const tenantCategories = tenantId ? tenantMegaMenuCategories[tenantId] : null;
  
  const hasTenantSpecificDest = hasTenantScopedNavigationContent(destinations as any, tenantId);
  const effectiveDestinations = (hasTenantSpecificDest || !tenantDestinations) 
    ? destinations 
    : tenantDestinations.map((d, i) => ({ ...d, _id: `tenant-dest-${i}` }));
  
  const hasTenantSpecificCat = hasTenantScopedNavigationContent(categories as any, tenantId);
  const effectiveCategories = (hasTenantSpecificCat || !tenantCategories)
    ? categories
    : tenantCategories.map((c, i) => ({ ...c, _id: `tenant-cat-${i}` }));

  useOnClickOutside(menuRef, onClose);

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : 'auto';
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isOpen]);

  const activityIcons: { [key: string]: React.ElementType } = {
    attractions: Landmark,
    museums: Landmark,
    'canal-cruises': Ticket,
    'city-passes': Ticket,
    'hop-on-hop-off': Ticket,
    'bike-tours': Ticket,
    'day-trips': Star,
    'combi-tickets': Star,
    'food-tours': Star,
    'speedboat-tours': Zap,
    'island-hopping': Compass,
    'snorkeling': Compass,
    'dolphin-watching': Heart,
    'sunset-cruises': Star,
    'glass-bottom-boat': Ticket,
    'fishing': Ticket,
    'private-charters': Star,
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div className="fixed inset-0 z-[9999] md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/50" onClick={onClose} />
          <motion.div
            ref={menuRef}
            className="absolute top-0 start-0 h-full w-full max-w-sm shadow-2xl bg-white"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            <div className="flex flex-col h-full">
              <div className="flex items-center justify-between p-6 border-b">
                <Image src={getLogo()} alt={getSiteName()} width={120} height={40} className="h-10 w-auto object-contain" />
                <button onClick={onClose} className="p-2 rounded-full text-slate-500 hover:bg-slate-100">
                  <X size={24} />
                </button>
              </div>

              {/* Account entry points are hidden while customer accounts are paused (lib/auth/customerAccounts). */}
              {customerAccountsEnabled() && (user ? (
                <div className="p-6 border-b">
                  <div className="flex items-center gap-3 mb-4">
                    {userImage ? (
                      <Image src={userImage} alt={user.name} width={40} height={40} className="rounded-full" />
                    ) : (
                      <div className="w-10 h-10 rounded-full flex items-center justify-center text-white" style={{ background: 'var(--gradient-primary)' }}>
                        <span className="text-lg font-bold uppercase">
                          {(user.name || user.firstName || 'U')[0]}
                        </span>
                      </div>
                    )}
                    <div>
                      <p className="font-medium text-slate-900">{user.name}</p>
                      <p className="text-sm text-slate-500">{user.email}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Link href="/user/profile" className="block py-2 text-slate-700 hover:text-[var(--primary-color)]" onClick={onClose}>{t('header.myProfile')}</Link>
                    <Link href="/user/bookings" className="block py-2 text-slate-700 hover:text-[var(--primary-color)]" onClick={onClose}>{t('header.myBookings')}</Link>
                    <button onClick={() => { logout(); onClose(); }} className="block py-2 w-full text-start text-red-600 hover:text-red-700">{t('header.signOut')}</button>
                  </div>
                </div>
              ) : (
                <div className="p-6 border-b">
                  <div className="space-y-3">
                    <Link href="/login" className="block w-full text-white text-center py-3 rounded-lg transition-colors hover:opacity-90" style={{ backgroundColor: 'var(--primary-color)' }}>{t('header.login')}</Link>
                    <Link href="/signup" className="block w-full border text-center py-3 rounded-lg transition-colors border-[var(--primary-color)] text-[var(--primary-color)] hover:bg-slate-50">{t('header.signup')}</Link>
                  </div>
                </div>
              ))}

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                <button onClick={() => { onOpenSearch(); onClose(); }} className="w-full flex items-center gap-3 p-4 rounded-lg text-start bg-slate-100">
                  <Search size={20} className="text-slate-500" />
                  <span className="text-slate-700">{t('search.searchTours')}</span>
                </button>

                <div>
                  <h3 className="font-bold text-lg mb-4 text-slate-800">
                    {t('header.destinations')}
                  </h3>
                  <div className="space-y-2">
                    {effectiveDestinations.map((dest: any) => (
                      <a key={dest._id} href={getTenantDestinationHref(dest)} className="block py-2 text-slate-700 hover:text-[var(--primary-color)]" onClick={onClose}>
                        {dest.name}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-lg mb-4 text-slate-800">
                    {t('header.activities')}
                  </h3>
                  <div className="space-y-2">
                    {effectiveCategories.map((activity: any) => {
                      const Icon = activityIcons[activity.slug] || Ticket;
                      return (
                        <a key={activity._id} href={getTenantCategoryHref(activity)} className="flex items-center gap-3 py-2 text-slate-700 hover:text-[var(--primary-color)]" onClick={onClose}>
                          <Icon size={16} />
                          <span>{activity.name}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between px-6 pt-5">
                <span className="font-semibold text-slate-700">{ui('appearance')}</span>
                <ThemeToggle />
              </div>
              <div className="p-6 border-t">
                <CurrencyLanguageSwitcher variant="footer" />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
MobileMenu.displayName = 'MobileMenu';

// =================================================================
// --- HEADER SEARCH BAR (desktop) ---
// =================================================================
const HeaderSearchBar: FC<{ onFocus: () => void; isTransparent: boolean }> = React.memo(({ onFocus, isTransparent }) => {
  const t = useTranslations();
  const _currentSuggestion = useSlidingText(SEARCH_SUGGESTIONS, 2500);
  const borderColor = isTransparent ? 'border-transparent' : 'border-slate-200';
  return (
    <div className="hidden lg:block flex-1 max-w-2xl mx-8 transition-colors duration-500">
      <div className="relative">
        <Search className={`absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 pointer-events-none transition-colors duration-500 ${isTransparent ? 'text-white' : 'text-slate-400'}`} />
        <button onClick={onFocus} className={`w-full text-start ps-12 pe-6 py-3 text-sm bg-white border-2 rounded-full shadow-sm hover:border-[var(--primary-color)] transition-colors ${borderColor}`}>
          <span className="text-black">{t('search.placeholder')}</span>
        </button>
      </div>
    </div>
  );
});
HeaderSearchBar.displayName = 'HeaderSearchBar';

// =================================================================
// --- MAIN HEADER COMPONENT (EXPORTED) ---
// =================================================================
interface HeaderProps {
  startSolid?: boolean;
  initialDestinations?: Destination[];
  initialCategories?: Category[];
}

export default function Header({
  startSolid = false,
  initialDestinations,
  initialCategories
}: HeaderProps) {
  const ui = useTranslations('ui');
  const [isMegaMenuOpen, setMegaMenuOpen] = useState(false);
  const [isMobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);
  const [authModalState, setAuthModalState] = useState<'login' | 'signup'>('login');

  const [destinations, setDestinations] = useState<Destination[]>(initialDestinations || []);
  const [categories, setCategories] = useState<Category[]>(initialCategories || []);
  const t = useTranslations();
  const locale = useLocale();
  const { tenant, getLogo, getSiteName } = useTenant();

  useEffect(() => {
    // Only fetch if data wasn't provided via props
    if (initialDestinations && initialCategories) return;

    const fetchNavData = async () => {
      try {
        const tenantId = tenant?.tenantId || 'default';
        const [destRes, catRes] = await Promise.all([
          fetch(`/api/destinations?tenantId=${encodeURIComponent(tenantId)}&locale=${encodeURIComponent(locale)}`),
          fetch(`/api/categories?featured=true&tenantId=${encodeURIComponent(tenantId)}&locale=${encodeURIComponent(locale)}`)
        ]);
        const destData = await destRes.json();
        const catData = await catRes.json();
        if (destData?.success) setDestinations(destData.data || []);
        if (catData?.success) setCategories(catData.data || []);
      } catch (error) {
        console.error('Failed to fetch nav data', error);
      }
    };
    fetchNavData();
  }, [initialDestinations, initialCategories, tenant?.tenantId, locale]); // Re-fetch when tenant or locale changes

  const { openCart, totalItems } = useCart();
  const { user, logout } = useAuth();
  const { openWishlistSidebar, wishlist } = useWishlist();

  const { scrollY, isVisible } = useScrollDirection();
  const { addSearchTerm } = useRecentSearches();

  const isScrolled = scrollY > 100;
  const isTransparent = !(isScrolled || isMegaMenuOpen || startSolid);
  // handlers
  const handleMegaMenuToggle = useCallback(() => setMegaMenuOpen(prev => !prev), []);
  const handleMobileSearchOpen = useCallback(() => setMobileSearchOpen(true), []);
  useEarlyTap('search', handleMobileSearchOpen);
  const handleMobileSearchClose = useCallback(() => setMobileSearchOpen(false), []);
  const handleMobileMenuOpen = useCallback(() => setMobileMenuOpen(true), []);
  useEarlyTap('menu', handleMobileMenuOpen);
  const handleMobileMenuClose = useCallback(() => setMobileMenuOpen(false), []);
  const handleAuthModalOpen = useCallback((state: 'login' | 'signup') => { setAuthModalState(state); setAuthModalOpen(true); }, []);
  const handleAuthModalClose = useCallback(() => setAuthModalOpen(false), []);
  const _handleSearch = useCallback((term: string) => addSearchTerm(term), [addSearchTerm]);

  // Tenant-aware styling
  const headerBg = isTransparent 
    ? 'bg-transparent' 
    : 'bg-white shadow-lg';
  const headerText = isTransparent 
    ? 'text-white' 
    : 'text-gray-800';
  const linkHoverColor = isTransparent 
    ? 'hover:text-gray-200' 
    : 'hover:text-[var(--primary-color)]';

  return (
    <>
     <header className={`fixed top-0 start-0 end-0 z-40 transition-all duration-300 ease-in-out ${isVisible ? 'translate-y-0' : '-translate-y-full'} ${headerBg} ${headerText}`}>
  {/* Fully transparent backdrop on all screen sizes */}
  {isTransparent && (
    <div className="absolute inset-0 bg-transparent" />
  )}
  
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
    <div className="flex items-center justify-between h-16 md:h-20">
      <div className="flex items-center gap-4 lg:gap-8">
        <Link href="/" className="flex items-center h-full">
          <Image src={getLogo()} alt={getSiteName()} width={160} height={64} priority className="h-12 md:h-14 lg:h-16 w-auto object-contain transition-colors duration-300" />
        </Link>

        <nav className="hidden md:flex items-center relative">
          <button
            onClick={handleMegaMenuToggle}
            onMouseEnter={() => setMegaMenuOpen(true)}
            className={`${headerText} ${linkHoverColor} flex items-center gap-1 font-semibold group text-sm lg:text-base`}
          >
            <span>{t('header.explore')}</span>
            <motion.div animate={{ rotate: isMegaMenuOpen ? 180 : 0 }} transition={{ duration: 0.3 }}>
              <ChevronDown size={20} />
            </motion.div>
          </button>
        </nav>
      </div>

      {isScrolled && <HeaderSearchBar onFocus={handleMobileSearchOpen} isTransparent={isTransparent} />}

      <div className="flex items-center gap-1.5 sm:gap-3 md:gap-5">
        <CurrencyLanguageSwitcher variant="header" headerLinkClasses={`${headerText} ${linkHoverColor}`} isTransparent={isTransparent} />

        <ThemeToggle transparent={isTransparent} className="hidden md:inline-flex" />

        <button
          onClick={openWishlistSidebar}
          className="relative group p-2 md:p-2 active:scale-95 transition-transform"
          aria-label={ui('wishlist')}
        >
          <Heart size={24} className={`${headerText} ${linkHoverColor} transition-colors`} />
          {wishlist?.length > 0 && (
            <span className="absolute -top-1 -end-1 md:-top-2 md:-end-2 text-white text-[10px] rounded-full h-5 w-5 flex items-center justify-center font-bold border-2 border-white shadow-lg" style={{ backgroundColor: 'var(--primary-color)' }}>
              {wishlist.length}
            </span>
          )}
        </button>

        <button
          onClick={openCart}
          className="relative group p-2 md:p-2 active:scale-95 transition-transform"
          aria-label={ui('openCart')}
        >
          <ShoppingCart size={24} className={`${headerText} ${linkHoverColor} transition-colors`} />
          {totalItems > 0 && (
            <span className="absolute -top-1 -end-1 md:-top-2 md:-end-2 text-white text-[10px] rounded-full h-5 w-5 flex items-center justify-center font-bold border-2 border-white shadow-lg" style={{ backgroundColor: 'var(--primary-color)' }}>
              {totalItems}
            </span>
          )}
        </button>

        <button data-early-tap="search" onClick={handleMobileSearchOpen} className={`${headerText} ${linkHoverColor} lg:hidden group p-2`} aria-label={ui('openSearch')}>
          <Search size={22} className="group-hover:text-[var(--primary-color)]" />
        </button>

        {/* Account entry points are hidden while customer accounts are paused (lib/auth/customerAccounts). */}
        {customerAccountsEnabled() && (user ? (
          <UserMenu user={user} onLogout={logout} />
        ) : (
          <div className="hidden md:flex items-center gap-3">
            <Link href="/login" className={`${headerText} ${linkHoverColor} font-semibold text-sm`}>{t('header.login')}</Link>
            <Link href="/signup" className="text-white px-4 py-2 rounded-full font-semibold text-sm transition-colors hover:opacity-90" style={{ backgroundColor: 'var(--primary-color)' }}>{t('header.signup')}</Link>
          </div>
        ))}

        <button data-early-tap="menu" onClick={handleMobileMenuOpen} className="md:hidden p-2" aria-label={ui('openMenu')}>
          <Menu size={24} className={`${headerText} ${linkHoverColor}`} />
        </button>
      </div>
    </div>
  </div>

  <MegaMenu
    isOpen={isMegaMenuOpen}
    onClose={() => setMegaMenuOpen(false)}
    destinations={destinations}
    categories={categories}
    tenantId={tenant?.tenantId}
  />
</header>

      {/* Mobile menu */}
      <MobileMenu
        isOpen={isMobileMenuOpen}
        onClose={handleMobileMenuClose}
        onOpenSearch={handleMobileSearchOpen}
        onOpenAuth={handleAuthModalOpen}
        destinations={destinations}
        categories={categories}
        tenantId={tenant?.tenantId}
      />

      {/* Mobile Inline Search */}
      <HeaderSearch
        isOpen={isMobileSearchOpen}
        onClose={handleMobileSearchClose}
        kinds={categories as TripKind[]}
      />

      {/* Auth modal */}
      <AuthModal isOpen={isAuthModalOpen} onClose={handleAuthModalClose} initialMode={authModalState} />

      {/* Global Styles */}
      <style jsx global>{`
        .ais-InstantSearch {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'SF Pro Display', 'SF Pro Text', system-ui, sans-serif;
        }

        .ais-SearchBox {
          display: none;
        }

        .ais-Hits-list {
          margin: 0;
          padding: 0;
          list-style: none;
        }

        .ais-Hits-item {
          margin: 0;
          padding: 0;
          border: none;
        }

        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }

        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </>
  );
}
