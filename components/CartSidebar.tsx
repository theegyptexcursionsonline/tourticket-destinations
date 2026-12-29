// components/CartSidebar.tsx
'use client';

import React, { FC } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShoppingCart, Trash2, Calendar, Clock, Users, Plus } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { useSettings } from '@/hooks/useSettings';
import SafeImage from '@/components/shared/SafeImage';
import { parseLocalDate } from '@/utils/date';
import { useLocale } from 'next-intl';
import { isRTL } from '@/i18n/config';
import { lineAddOnQuantity, lineGuestBreakdown, lineTotal } from '@/lib/checkout/lineTotals';
import { bookingTerms } from '@/lib/policy/bookingTerms';

const CartSidebar: FC = () => {
    const t = useTranslations();
    const locale = useLocale();
    const rtl = isRTL(locale);
    const router = useRouter();
    const { isCartOpen, closeCart, cart, totalItems, removeFromCart } = useCart();
    const { formatPrice } = useSettings();

  // One line total for every surface: the tour subtotal at the departure's
    // guest prices (whole-unit options per unit), plus add-ons billed by the
    // same clamp the server applies — see lib/checkout/lineTotals.ts.
    const getItemTotal = (item: any) => lineTotal(item);
    const guestLabel = (guest: 'adult' | 'child' | 'infant', count: number) => {
        if (guest === 'adult') return count > 1 ? t('booking.adults') : t('booking.adult');
        if (guest === 'child') return count > 1 ? t('booking.children') : t('booking.child');
        return count > 1 ? t('booking.infants') : t('booking.infant');
    };

    // Calculate total price including add-ons and booking options
    const cartTotal = cart.reduce((acc, item) => {
        return acc + getItemTotal(item);
    }, 0);

    const handleCheckout = () => {
        closeCart();
        // Create a descriptive tour name from cart items
        const tourCount = cart.length;
        const tourName = tourCount === 1 
            ? cart[0].title 
            : `${tourCount} Amazing Experiences`;
        const encodedTourName = encodeURIComponent(tourName);
        // Show the customer what they are buying, not stock filler.
        const heroImage = tourCount === 1 ? cart[0]?.image : undefined;
        const imageParam = heroImage ? `&image=${encodeURIComponent(heroImage)}` : '';
        router.push(`/redirecting?to=/checkout&tour=${encodedTourName}${imageParam}`);
    };

    const handleStartExploring = () => {
        closeCart();
        router.push('/');
    };

    const formatDate = (dateString: string) => {
        const date = parseLocalDate(dateString);
        if (!date) return t('booking.noDateSelected');
        return date.toLocaleDateString(locale, {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
    };
    
    return (
        <AnimatePresence>
            {isCartOpen && (
                <motion.div
                    className={`fixed inset-0 z-50 flex ${rtl ? 'justify-start' : 'justify-end'}`}
                    initial="hidden"
                    animate="visible"
                    exit="hidden"
                    aria-modal="true"
                    role="dialog"
                >
                    <motion.div
                        className="absolute inset-0 bg-black/60"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={closeCart}
                    />
                    <motion.div
                        className="relative bg-slate-50 h-full w-full max-w-md shadow-2xl flex flex-col"
                        dir={rtl ? 'rtl' : 'ltr'}
                        initial={{ x: rtl ? '-100%' : '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: rtl ? '-100%' : '100%' }}
                        transition={{ type: 'spring', stiffness: 350, damping: 35 }}
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between p-5 border-b bg-white">
                            <h2 className="text-xl font-bold text-slate-800">
                                {t('cart.title')} ({totalItems})
                            </h2>
                            <button
                                onClick={closeCart}
                                className="p-2 rounded-full text-slate-500 hover:bg-slate-100 transition-colors"
                                aria-label={t('common.close')}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Cart Items or Empty State */}
                        <div className="flex-1 overflow-y-auto p-4">
                            {cart.length === 0 ? (
                                <div className="flex flex-col items-center justify-center text-center h-full text-slate-400">
                                    <ShoppingCart size={64} className="stroke-1 mb-4" />
                                    <h3 className="text-lg font-semibold text-slate-600">{t('cart.empty')}</h3>
                                    <p className="mt-1 text-sm">{t('cart.emptyDescription')}</p>
                                    <button
                                        onClick={handleStartExploring}
                                        className="mt-6 bg-red-600 text-white font-bold py-3 px-6 rounded-full transition-transform transform hover:scale-105"
                                    >
                                        {t('cart.exploreTours')}
                                    </button>
                                </div>
                            ) : (
                                <ul className="space-y-4">
                                    <AnimatePresence>
                                        {cart.map((item) => (
                                            <motion.li
                                                key={item.uniqueId || item.id || item._id}
                                                layout
                                                initial={{ opacity: 0, y: 20 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, x: -50, transition: { duration: 0.2 } }}
                                                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
                                            >
                                                {/* Main Item Info */}
                                                <div className="flex items-start gap-3 p-4">
                                                    <SafeImage
                                                        src={item.image || '/hero1.jpg'}
                                                        alt={item.title}
                                                        width={80}
                                                        height={80}
                                                        className="w-20 h-20 rounded-lg object-cover flex-shrink-0"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <h3 className="font-bold text-slate-800 leading-tight line-clamp-2 mb-2">
                                                            {item.title}
                                                        </h3>
                                                        
                                                        {/* Booking Details */}
                                                        <div className="space-y-1 mb-3">
                                                            <div className="flex items-center gap-2 text-xs text-slate-500">
                                                                <Calendar size={12} />
                                                                <span>{formatDate(item.selectedDate)}</span>
                                                                <Clock size={12} className="ms-2" />
                                                                <span>{item.selectedTime}</span>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-xs text-slate-500">
                                                                <Users size={12} />
                                                                <span>
                                                                    {item.quantity} {item.quantity > 1 ? t('booking.adults') : t('booking.adult')}
                                                                    {item.childQuantity > 0 &&
                                                                        `, ${item.childQuantity} ${item.childQuantity > 1 ? t('booking.children') : t('booking.child')}`
                                                                    }
                                                                    {item.infantQuantity > 0 &&
                                                                        `, ${item.infantQuantity} ${item.infantQuantity > 1 ? t('booking.infants') : t('booking.infant')}`
                                                                    }
                                                                </span>
                                                            </div>
                                                            {/* Child/infant lines appear when this departure prices them
                                                                differently from the network default, so the cart shows
                                                                exactly what checkout will charge. */}
                                                            {lineGuestBreakdown(item).some((line) => line.differsFromDefault) && (
                                                                <div className="space-y-0.5 pt-1" data-testid="guest-price-breakdown">
                                                                    {lineGuestBreakdown(item).map((line) => (
                                                                        <div key={line.guest} className="flex items-center justify-between text-xs text-slate-500">
                                                                            <span>{line.count} × {guestLabel(line.guest, line.count)} ({formatPrice(line.unitPrice)})</span>
                                                                            <span className="font-medium text-slate-700">{formatPrice(line.total)}</span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Price */}
                                                        <div className="flex items-center justify-between">
                                                            <span className="font-bold text-lg text-red-600">
                                                                {formatPrice(getItemTotal(item))}
                                                            </span>
                                                            <button
                                                                onClick={() => removeFromCart(item.uniqueId!)}
                                                                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors"
                                                                aria-label={`${t('cart.remove')} ${item.title}`}
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Add-ons Section */}
                                                {item.selectedAddOns && 
                                                 item.selectedAddOnDetails && 
                                                 Object.keys(item.selectedAddOns).length > 0 && (
                                                    <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
                                                        <h4 className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1">
                                                            <Plus size={12} />
                                                            {t('booking.addOns')}
                                                        </h4>
                                                        <div className="space-y-1">
                                                            {Object.entries(item.selectedAddOns).map(([addOnId, quantity]) => {
                                                                const addOnDetail = item.selectedAddOnDetails?.[addOnId];
                                                                if (!addOnDetail || quantity === 0) return null;

                                                                const addOnQuantity = lineAddOnQuantity(item, addOnId);
                                                                const addOnTotal = addOnDetail.price * addOnQuantity;

                                                                return (
                                                                    <div key={addOnId} className="flex items-center justify-between text-xs">
                                                                        <span className="text-slate-600 truncate pe-2">
                                                                            {addOnDetail.title}
                                                                            {addOnDetail.perGuest && ` (${addOnQuantity}x)`}
                                                                        </span>
                                                                        <span className="text-slate-700 font-medium">
                                                                            {formatPrice(addOnTotal)}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            )}
                        </div>
                        
                        {/* Footer */}
                        {cart.length > 0 && (
                            <div className="border-t bg-white shadow-inner">
                                {/* Summary */}
                                <div className="p-4 space-y-2">
                                    <div className="flex justify-between text-sm text-slate-600">
                                        <span>{t('cart.itemsInCart', { count: totalItems })}</span>
                                        <span>{formatPrice(cartTotal)}</span>
                                    </div>
                                    <div className="flex justify-between items-baseline text-slate-800">
                                        <span className="text-lg font-semibold">{t('price.total')}</span>
                                        <span className="text-2xl font-bold text-red-600">{formatPrice(cartTotal)}</span>
                                    </div>
                                    <p data-testid="basket-fee-note" className="text-sm text-slate-600">{bookingTerms(locale).feeNote}</p>
                                </div>

                                {/* Checkout Button */}
                                <div className="p-4 pt-0">
                                    <button
                                        onClick={handleCheckout}
                                        className="w-full bg-red-600 text-white font-bold py-4 rounded-xl text-lg flex items-center justify-center gap-2 transition-all transform hover:scale-105 hover:bg-red-700"
                                    >
                                        {t('cart.checkout')}
                                    </button>
                                </div>
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default CartSidebar;
