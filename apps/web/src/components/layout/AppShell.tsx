'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  BellRing,
  Boxes,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Gift, Database,
  Eye,
  FileSearch,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Receipt,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Truck,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { PermissionKey, USER_ROLE_LABELS, UserRole } from '@shopcontrol/shared';
import { apiFetch } from '@/lib/api-client';
import {
  disableWebPushNotifications,
  enableWebPushNotifications,
  getCurrentPushUiState,
  PushUiStatus,
  sendTestWebPush,
  syncOrEnsurePushSubscription,
} from '@/lib/push-notifications';
import { OwnerWorkspaceMode, useAuth } from '@/components/providers/AuthProvider';
import { InstallAppActions, usePwaInstall } from '@/components/pwa/PwaInstallProvider';
import { AccessDeniedState, LoadingSkeleton } from '@/components/ui/StateViews';

interface NavItem {
  href: string;
  label: string;
  shortLabel?: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPerm?: PermissionKey;
  inMobileDock?: boolean;
}

interface NotificationItem {
  id: string;
  type: string;
  priority: 'INFO' | 'WARNING' | 'URGENT';
  title: string;
  message: string;
  shopId: string | null;
  shopName: string | null;
  targetPath: string | null;
  isRead: boolean;
  createdAt: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  priority: 'INFO' | 'WARNING' | 'URGENT';
}

function playNotificationChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.2, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(987.77, now + 0.12);
    gain2.gain.setValueAtTime(0.25, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.5);
  } catch {
    // Autoplay restrictions before user gesture, safely ignored
  }
}

const OWNER_SUPERVISION_NAV: NavItem[] = [
  { href: '/owner', label: 'Tableau de bord', shortLabel: 'Accueil', group: 'Pilotage', icon: LayoutDashboard, inMobileDock: true },
  { href: '/owner/shops', label: 'Boutiques & QR', shortLabel: 'Boutiques', group: 'Pilotage', icon: Store, inMobileDock: true },
  { href: '/owner/reports', label: 'Bilans & Exports', shortLabel: 'Bilans', group: 'Pilotage', icon: BarChart3, inMobileDock: true },
  { href: '/owner/costs', label: 'Coûts d’achat', shortLabel: 'Coûts', group: 'Pilotage', icon: Wallet },
  { href: '/owner/restock', label: 'Réappro. Automatique', shortLabel: 'Réappro', group: 'Pilotage', icon: Sparkles, inMobileDock: true },
  { href: '/owner/subscription', label: 'Mon abonnement', shortLabel: 'Abonnement', group: 'Pilotage', icon: Crown },
  { href: '/owner/agents', label: 'Équipe & Agents', shortLabel: 'Agents', group: 'Organisation', icon: Users },
  { href: '/owner/growth', label: 'Croissance & Compta', shortLabel: 'Croissance', group: 'Pilotage', icon: Gift },
  { href: '/owner/operators', label: 'Opérateurs', group: 'Organisation', icon: UserCheck },
  { href: '/messaging', label: 'Messagerie', shortLabel: 'Messages', group: 'Communication', icon: MessageSquare, inMobileDock: true },
];

const OWNER_MANAGEMENT_NAV: NavItem[] = [
  { href: '/pos', label: 'Ventes / POS', shortLabel: 'POS', group: 'Comptoir', icon: ShoppingCart, inMobileDock: true },
  { href: '/commerce/orders', label: 'Commandes QR', shortLabel: 'Cmds', group: 'Comptoir', icon: ShoppingBag, inMobileDock: true },
  { href: '/commerce/cash', label: 'Caisse', group: 'Comptoir', icon: Banknote, inMobileDock: true },
  { href: '/commerce/documents', label: 'Tickets & Avoirs', shortLabel: 'Tickets', group: 'Comptoir', icon: FileText },
  { href: '/commerce/products', label: 'Produits', group: 'Catalogue', icon: Package, inMobileDock: true },
  { href: '/commerce/stock', label: 'Stocks', group: 'Catalogue', icon: Boxes },
  { href: '/commerce/clients', label: 'Clients & Dettes', shortLabel: 'Clients', group: 'Gestion', icon: Receipt },
  { href: '/commerce/purchases', label: 'Achats', group: 'Gestion', icon: Truck },
  { href: '/commerce/expenses', label: 'Dépenses', group: 'Gestion', icon: Wallet },
  { href: '/commerce/transfers', label: 'Transferts', group: 'Gestion', icon: ArrowLeftRight },
  { href: '/messaging', label: 'Messagerie', shortLabel: 'Messages', group: 'Communication', icon: MessageSquare },
];

const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Tableau de bord', shortLabel: 'Accueil', group: 'Plateforme', icon: LayoutDashboard, inMobileDock: true },
  { href: '/admin/merchants', label: 'Marchands', group: 'Plateforme', icon: Building2, inMobileDock: true },
  { href: '/admin/shops', label: 'Boutiques & BDD', shortLabel: 'Boutiques', group: 'Plateforme', icon: Database, inMobileDock: true },
  { href: '/admin/partners', label: 'Partenaires', shortLabel: 'Partenaires', group: 'Plateforme', icon: Share2 },
  { href: '/admin/platform', label: 'Abonnements & Support', shortLabel: 'SaaS', group: 'Plateforme', icon: Crown, inMobileDock: true },
  { href: '/admin/finances', label: 'Mes Finances & Dépenses', shortLabel: 'Finances', group: 'Plateforme', icon: Banknote, inMobileDock: true },
  { href: '/messaging', label: 'Messagerie', group: 'Communication', icon: MessageSquare },
  { href: '/admin/security', label: 'Sécurité & Audit', shortLabel: 'Audit', group: 'Administration', icon: ShieldCheck },
  { href: '/admin/profile', label: 'Mon profil & 2FA', shortLabel: 'Profil', group: 'Compte', icon: User },
];

const PARTNER_NAV: NavItem[] = [
  { href: '/partner', label: 'Tableau de bord', shortLabel: 'Accueil', group: 'Espace partenaire', icon: LayoutDashboard, inMobileDock: true },
  { href: '/partner/enroll', label: 'Inscrire une boutique', shortLabel: 'Inscrire', group: 'Acquisition', icon: UserPlus, inMobileDock: true },
  { href: '/partner/link', label: 'Mon lien', shortLabel: 'Mon lien', group: 'Acquisition', icon: Share2 },
  { href: '/partner/shops', label: 'Mes boutiques', shortLabel: 'Boutiques', group: 'Acquisition', icon: Store },
  { href: '/partner/commissions', label: 'Mes commissions', shortLabel: 'Commissions', group: 'Finances', icon: Banknote, inMobileDock: true },
  { href: '/partner/withdrawals', label: 'Mes retraits', shortLabel: 'Retraits', group: 'Finances', icon: Wallet, inMobileDock: true },
];

const AGENT_NAV: NavItem[] = [
  { href: '/agent', label: 'Accueil boutique', shortLabel: 'Accueil', group: 'Comptoir', icon: Store, inMobileDock: true },
  { href: '/pos', label: 'Ventes / POS', shortLabel: 'POS', group: 'Comptoir', icon: ShoppingCart, requiredPerm: 'sales:read', inMobileDock: true },
  { href: '/commerce/orders', label: 'Commandes QR', shortLabel: 'Cmds', group: 'Comptoir', icon: ShoppingBag, requiredPerm: 'orders:read', inMobileDock: true },
  { href: '/commerce/cash', label: 'Caisse', group: 'Comptoir', icon: Banknote, requiredPerm: 'cash:read', inMobileDock: true },
  { href: '/commerce/documents', label: 'Tickets & Avoirs', shortLabel: 'Tickets', group: 'Comptoir', icon: FileText, requiredPerm: 'sales:read' },
  { href: '/commerce/products', label: 'Produits', group: 'Gestion', icon: Package, requiredPerm: 'products:read' },
  { href: '/commerce/stock', label: 'Stocks', group: 'Gestion', icon: Boxes, requiredPerm: 'stock:read' },
  { href: '/commerce/clients', label: 'Clients & Dettes', shortLabel: 'Clients', group: 'Gestion', icon: Receipt, requiredPerm: 'clients:read' },
  { href: '/commerce/expenses', label: 'Dépenses', group: 'Gestion', icon: Wallet, requiredPerm: 'expenses:create' },
  { href: '/commerce/transfers', label: 'Transferts', group: 'Gestion', icon: ArrowLeftRight, requiredPerm: 'stock:read' },
  { href: '/messaging', label: 'Messagerie', group: 'Communication', icon: MessageSquare },
];

export function AppShell({
  allowedRoles,
  hero,
  hideHero = false,
  title,
  subtitle,
  headerActions,
  children,
}: {
  allowedRoles: UserRole[];
  hero?: React.ReactNode;
  hideHero?: boolean;
  title?: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    loading,
    user,
    merchant,
    shops,
    selectedShopId,
    setSelectedShopId,
    ownerMode,
    setOwnerMode,
    activeOperator,
    supportGrantId,
    setSupportGrantId,
    logout,
  } = useAuth();
  const { openIosGuide } = usePwaInstall();

  // Obligation de modifier le mot de passe provisoire dès la première connexion (boutiques créées par partenaire/admin)
  useEffect(() => {
    if (!loading && user?.mustChangePassword && pathname !== '/change-password') {
      router.replace('/change-password');
    }
  }, [loading, user?.mustChangePassword, pathname, router]);

  // Sidebar fermé par défaut avec mémorisation locale
  const [expanded, setExpandedState] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem('shopcontrol_sidebar_expanded');
    if (saved !== null) {
      setExpandedState(saved === 'true');
    } else {
      setExpandedState(false);
    }
  }, []);

  const setExpanded = (valueOrFn: boolean | ((prev: boolean) => boolean)) => {
    setExpandedState((prev) => {
      const next = typeof valueOrFn === 'function' ? valueOrFn(prev) : valueOrFn;
      if (typeof window !== 'undefined') {
        localStorage.setItem('shopcontrol_sidebar_expanded', String(next));
      }
      return next;
    });
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileCollapsed, setMobileCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [dismissedAnn, setDismissedAnn] = useState<string[]>([]);
  const [pushStatus, setPushStatus] = useState<PushUiStatus>('unsupported');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [pushServerInfo, setPushServerInfo] = useState<{
    activeCount: number;
    currentDeviceRegistered: boolean;
    lastError: string | null;
  } | null>(null);
  const [pushPromptDismissed, setPushPromptDismissed] = useState(true);

  // Alertes centrales prioritaires (Pop-up au centre de l'écran, impossible à rater)
  const [activeAlert, setActiveAlert] = useState<NotificationItem | null>(null);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<string>>(() => new Set());
  const [isConfirmingOrder, setIsConfirmingOrder] = useState(false);
  const [confirmSuccessMsg, setConfirmSuccessMsg] = useState<string | null>(null);
  const previousNotifIdsRef = useRef<Set<string>>(new Set());
  const initialAlertCheckRef = useRef(false);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  // Masque le dock inférieur mobile dès que l'utilisateur saisit du texte (clavier virtuel)
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [viewportHeightPx, setViewportHeightPx] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let focusOutTimer: number | null = null;

    const checkKeyboard = () => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable);
      const vv = window.visualViewport;
      const isVvShrunk = Boolean(vv && window.innerHeight - vv.height > 120);
      setKeyboardVisible(Boolean(isInput || isVvShrunk));
      if (hideHero && vv && window.innerHeight - vv.height > 100) {
        setViewportHeightPx(Math.round(vv.height));
        if (window.scrollY !== 0) window.scrollTo(0, 0);
      } else {
        setViewportHeightPx(null);
      }
    };

    const onFocusOut = () => {
      if (focusOutTimer) window.clearTimeout(focusOutTimer);
      focusOutTimer = window.setTimeout(checkKeyboard, 80);
    };

    window.addEventListener('focusin', checkKeyboard);
    window.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', checkKeyboard);

    return () => {
      if (focusOutTimer) window.clearTimeout(focusOutTimer);
      window.removeEventListener('focusin', checkKeyboard);
      window.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', checkKeyboard);
    };
  }, [hideHero]);

  // Détection de mise à jour gérée globalement par NetworkStatusProvider (sans coupure)

  // Fermeture des menus déroulants au clic extérieur
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const effectiveNotifShopId = useMemo(() => {
    if (!user || shops.length === 0) return '';
    if (user.role === 'SUPER_ADMIN' && !supportGrantId) return '';
    if (user.role === 'AGENT') return shops[0]?.shopId || '';
    if (selectedShopId && selectedShopId !== 'ALL' && shops.some((s) => s.shopId === selectedShopId)) {
      return selectedShopId;
    }
    if (ownerMode === 'management' || pathname === '/pos' || pathname.startsWith('/commerce/')) {
      return (shops.find((s) => s.status === 'ACTIVE') || shops[0])?.shopId || '';
    }
    return '';
  }, [user, shops, supportGrantId, selectedShopId, ownerMode, pathname]);

  const activeNotifShopName = useMemo(
    () => (effectiveNotifShopId ? shops.find((s) => s.shopId === effectiveNotifShopId)?.shopName ?? null : null),
    [effectiveNotifShopId, shops],
  );

  useEffect(() => {
    // Lors d'un changement de boutique, réinitialiser le suivi afin de ne pas rejouer d'anciennes alertes en pop-up
    initialAlertCheckRef.current = false;
    previousNotifIdsRef.current = new Set();
    setActiveAlert(null);
  }, [effectiveNotifShopId]);

  const refreshPushServerStatus = useCallback(async () => {
    if (!user || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      let endpointParam = '';
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub?.endpoint) {
        endpointParam = `?endpoint=${encodeURIComponent(sub.endpoint)}`;
      }
      const res = await apiFetch<{
        activeCount: number;
        currentDeviceRegistered: boolean;
        lastError?: string | null;
      }>(`/notifications/push/status${endpointParam}`, { requiresOnline: false });
      setPushServerInfo({
        activeCount: res.activeCount ?? 0,
        currentDeviceRegistered: Boolean(res.currentDeviceRegistered),
        lastError: res.lastError ?? null,
      });
    } catch {
      // ignore offline
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const initPush = async () => {
      let state = await getCurrentPushUiState();
      if (!active) return;
      if (state === 'enabled' || (typeof Notification !== 'undefined' && Notification.permission === 'granted')) {
        state = await syncOrEnsurePushSubscription();
        if (!active) return;
      }
      setPushStatus(state);
      void refreshPushServerStatus();
      if (typeof window !== 'undefined') {
        const dismissedAt = Number(localStorage.getItem('shopcontrol_push_prompt_dismissed_at') || 0);
        const withinWeek = dismissedAt > 0 && Date.now() - dismissedAt < 7 * 86_400_000;
        setPushPromptDismissed(withinWeek);
      }
    };
    void initPush();
    return () => {
      active = false;
    };
  }, [user, refreshPushServerStatus]);

  const handleEnablePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await enableWebPushNotifications();
      setPushStatus(res.status);
      if (res.status === 'enabled') {
        playNotificationChime();
        setPushFeedback('Alertes téléphone activées !');
        setPushPromptDismissed(true);
        void refreshPushServerStatus();
      } else if (res.status === 'denied') {
        setPushFeedback('Permission refusée dans votre navigateur.');
      } else if (res.status === 'ios_install_required') {
        setPushFeedback('Sur iPhone : ajoutez l’app sur l’écran d’accueil pour recevoir les alertes.');
        openIosGuide();
      } else if (res.status === 'unsupported') {
        setPushFeedback('Ce navigateur ne supporte pas encore les alertes Web Push (utilisez HTTPS).');
      }
    } catch (err) {
      setPushFeedback(
        err instanceof Error ? err.message : 'Impossible d’activer les notifications Push.',
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      await disableWebPushNotifications();
      const next = await getCurrentPushUiState();
      setPushStatus(next);
      setPushFeedback('Alertes téléphone désactivées sur cet appareil.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await sendTestWebPush();
      if (res.sent > 0) {
        setPushFeedback(
          `Notification envoyée sur ${res.sent} appareil(s) ! Réduisez l’app puis testez un message.`,
        );
      } else if (res.errors && res.errors.length > 0) {
        setPushFeedback(`Échec d’envoi : ${res.errors[0]}`);
      } else {
        setPushFeedback('Aucun appareil actif trouvé — cliquez Activer sur ce téléphone.');
      }
    } catch (err) {
      setPushFeedback(err instanceof Error ? err.message : 'Échec du test.');
    } finally {
      setPushBusy(false);
    }
  };

  const dismissPushPrompt = () => {
    setPushPromptDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('shopcontrol_push_prompt_dismissed_at', String(Date.now()));
    }
  };

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const qs = new URLSearchParams({ limit: '12' });
      if (effectiveNotifShopId) qs.set('shopId', effectiveNotifShopId);
      const res = await apiFetch<{ items: NotificationItem[]; unreadCount: number }>(
        `/notifications?${qs.toString()}`,
        { requiresOnline: false },
      );
      setNotifications(res.items);
      setUnreadCount(res.unreadCount);

      // Détection des alertes prioritaires pour affichage au centre
      const unreadAlerts = res.items.filter(
        (n) => !n.isRead && !dismissedAlertIds.has(n.id),
      );

      if (!initialAlertCheckRef.current) {
        initialAlertCheckRef.current = true;
        // Au chargement initial, si une commande récente ou alerte urgente (< 20 min) est présente
        const urgentRecent = unreadAlerts.find((n) => {
          const ageMs = Date.now() - new Date(n.createdAt).getTime();
          return (
            (n.priority === 'URGENT' || n.type === 'ONLINE_ORDER' || n.type === 'ORDER') &&
            ageMs < 20 * 60 * 1000
          );
        });
        if (urgentRecent) {
          setActiveAlert(urgentRecent);
          playNotificationChime();
        }
      } else {
        // En cours d'utilisation : dès qu'un nouvel ID de notification arrive et est non lu
        const freshAlert = unreadAlerts.find(
          (n) => !previousNotifIdsRef.current.has(n.id),
        );
        if (freshAlert) {
          setActiveAlert(freshAlert);
          playNotificationChime();
        }
      }

      previousNotifIdsRef.current = new Set(res.items.map((n) => n.id));
    } catch {
      // ignore offline
    }
  }, [user, effectiveNotifShopId, dismissedAlertIds]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    void loadNotifications();
    apiFetch<AnnouncementItem[]>('/announcements/active', { requiresOnline: false })
      .then((list) => setAnnouncements(Array.isArray(list) ? list : []))
      .catch(() => undefined);
    // Polling rapide toutes les 12s pour une détection quasi temps réel des commandes vitrine
    const timer = window.setInterval(loadNotifications, 12_000);
    return () => window.clearInterval(timer);
  }, [user, loadNotifications]);

  // Touche Échap pour refermer l'alerte centrale sans bloquer l'écran
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeAlert) {
        setDismissedAlertIds((prev) => new Set([...prev, activeAlert.id]));
        setActiveAlert(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeAlert]);

  const handleDismissAlert = (alertItem: NotificationItem) => {
    setDismissedAlertIds((prev) => new Set([...prev, alertItem.id]));
    setActiveAlert(null);
  };

  const handleAlertMarkAsRead = async (alertItem: NotificationItem) => {
    await handleMarkRead(alertItem, false);
    setActiveAlert(null);
  };

  const handleOpenAlertTarget = async (alertItem: NotificationItem) => {
    setActiveAlert(null);
    await handleMarkRead(alertItem, true);
  };

  const handleDirectConfirmOrder = async (alertItem: NotificationItem) => {
    let targetShopId = '';
    let targetOrderId = '';
    if (alertItem.targetPath) {
      const matchShop = alertItem.targetPath.match(/shopId=([a-f0-9-]+)/i);
      const matchOrder = alertItem.targetPath.match(/orderId=([a-f0-9-]+)/i);
      if (matchShop) targetShopId = matchShop[1];
      if (matchOrder) targetOrderId = matchOrder[1];
    }
    if (!targetShopId || !targetOrderId) {
      await handleMarkRead(alertItem);
      setActiveAlert(null);
      if (alertItem.targetPath) router.push(alertItem.targetPath);
      return;
    }

    setIsConfirmingOrder(true);
    try {
      await apiFetch(`/shops/${targetShopId}/orders/${targetOrderId}/confirm`, {
        method: 'POST',
        shopId: targetShopId,
        operatorId: activeOperator?.id,
      });
      setConfirmSuccessMsg('Commande confirmée et stock réservé avec succès !');
      await apiFetch(`/notifications/${alertItem.id}/read`, { method: 'PATCH' }).catch(() => undefined);
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === alertItem.id ? { ...n, isRead: true } : n)),
      );
      setTimeout(() => {
        setConfirmSuccessMsg(null);
        setActiveAlert(null);
      }, 1500);
    } catch {
      // Si la confirmation directe nécessite un PIN ou échoue, ouvrir la commande sur sa page
      setActiveAlert(null);
      if (alertItem.targetPath) router.push(alertItem.targetPath);
    } finally {
      setIsConfirmingOrder(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#edf1f5] p-4 sm:p-6">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user) return null;

  const effectiveAllowed =
    allowedRoles.includes(user.role) ||
    (user.role === 'SUPER_ADMIN' && Boolean(supportGrantId) && allowedRoles.includes('OWNER'));

  if (!effectiveAllowed) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#edf1f5] p-6">
        <AccessDeniedState />
      </div>
    );
  }

  const navRole =
    user.role === 'SUPER_ADMIN' && supportGrantId
      ? 'OWNER'
      : (user.role as 'SUPER_ADMIN' | 'OWNER' | 'AGENT' | 'PARTNER');

  const isOwnerLike = navRole === 'OWNER';
  const agentPerms = user.role === 'AGENT' ? shops[0]?.permissions : null;

  const rawNav =
    navRole === 'SUPER_ADMIN'
      ? ADMIN_NAV
      : navRole === 'PARTNER'
        ? PARTNER_NAV
        : navRole === 'AGENT'
          ? AGENT_NAV
          : ownerMode === 'management'
            ? OWNER_MANAGEMENT_NAV
            : OWNER_SUPERVISION_NAV;

  const navItems = rawNav.filter((item) => {
    if (!item.requiredPerm || user.role !== 'AGENT') return true;
    return Boolean(agentPerms?.[item.requiredPerm]);
  });

  const mobileDockItems = navItems.filter((i) => i.inMobileDock).slice(0, 4);

  const groupedNav = navItems.reduce<Array<{ group: string; items: NavItem[] }>>((acc, item) => {
    const existing = acc.find((g) => g.group === item.group);
    if (existing) existing.items.push(item);
    else acc.push({ group: item.group, items: [item] });
    return acc;
  }, []);

  const activeShop = shops.find((s) => s.shopId === selectedShopId);
  // Marque dynamique dans le sidebar : logo & nom de la boutique active (ou première boutique / entreprise)
  const brandShop = activeShop || shops[0] || null;
  const brandTitle =
    user.role === 'SUPER_ADMIN' && !supportGrantId
      ? 'Administration'
      : user.role === 'PARTNER'
        ? 'Programme Partenaires'
        : activeShop
          ? activeShop.shopName
          : shops.length === 1
            ? shops[0].shopName
            : merchant?.name || 'Espace Boutique';
  const brandSubtitle =
    user.role === 'SUPER_ADMIN' && !supportGrantId
      ? 'Plateforme'
      : user.role === 'PARTNER'
        ? 'Partenaire commercial'
        : activeShop && merchant?.name && activeShop.shopName !== merchant.name
          ? merchant.name
          : USER_ROLE_LABELS[user.role];
  const brandLogoUrl = brandShop?.logoUrl || null;
  const brandMonogram = brandTitle
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'B';

  const isPendingVerification =
    merchant?.status === 'SUSPENDED' &&
    (merchant.hasPendingPaymentVerification !== undefined
      ? merchant.hasPendingPaymentVerification
      : (merchant.statusReason ?? '').toLowerCase().includes('en attente de validation'));
  const isSuspended =
    !isPendingVerification &&
    (merchant?.status === 'SUSPENDED' ||
      merchant?.status === 'TERMINATED' ||
      activeShop?.status === 'SUSPENDED');
  const isPastDue = merchant?.status === 'PAST_DUE';
  const visibleAnnouncements = announcements.filter((a) => !dismissedAnn.includes(a.id));

  const allPossibleNav = [
    ...OWNER_SUPERVISION_NAV,
    ...OWNER_MANAGEMENT_NAV,
    ...ADMIN_NAV,
    ...PARTNER_NAV,
    ...AGENT_NAV,
  ];
  const isNavActive = (href: string) =>
    pathname === href ||
    (href !== '/admin' && href !== '/owner' && href !== '/agent' && href !== '/partner' && pathname.startsWith(href));

  const currentNavItem =
    navItems.find((i) => isNavActive(i.href)) ||
    allPossibleNav.find((i) => isNavActive(i.href)) ||
    null;

  const pageTitle =
    pathname === '/owner/settings'
      ? 'Paramètres & Boutique'
      : pathname === '/owner/audit'
        ? 'Journal d’audit'
        : pathname === '/commerce/import'
          ? 'Import CSV'
          : pathname === '/agent/profile'
            ? 'Mon profil'
            : pathname === '/setup-2fa'
              ? 'Sécurité 2FA'
              : currentNavItem?.label || brandTitle;

  const CurrentIcon =
    pathname === '/owner/settings'
      ? Settings
      : pathname === '/owner/audit'
        ? FileSearch
        : pathname === '/commerce/import'
          ? Upload
          : pathname === '/agent/profile'
            ? User
            : currentNavItem?.icon || LayoutDashboard;

  const initials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  const profileHref =
    user.role === 'AGENT'
      ? '/agent/profile'
      : user.role === 'PARTNER'
        ? '/partner/withdrawals'
        : user.role === 'SUPER_ADMIN' && !supportGrantId
          ? '/admin/profile'
          : '/owner/settings';

  const settingsHref =
    user.role === 'AGENT'
      ? '/agent/profile'
      : user.role === 'PARTNER'
        ? '/partner/withdrawals'
        : user.role === 'SUPER_ADMIN' && !supportGrantId
          ? '/admin/profile'
          : '/owner/settings';

  const handleSwitchOwnerMode = (nextMode: OwnerWorkspaceMode) => {
    setOwnerMode(nextMode);
    setMobileOpen(false);
    if (nextMode === 'management') {
      if (pathname === '/owner' || pathname.startsWith('/owner/')) {
        router.push('/pos');
      }
    } else {
      if (pathname === '/pos' || pathname.startsWith('/commerce/')) {
        router.push('/owner');
      }
    }
  };

  const handleMarkRead = async (notif: NotificationItem, navigate = true) => {
    if (!notif.isRead) {
      await apiFetch(`/notifications/${notif.id}/read`, { method: 'PATCH' }).catch(() => undefined);
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)),
      );
    }
    if (navigate) {
      if (
        notif.shopId &&
        user?.role === 'OWNER' &&
        selectedShopId !== notif.shopId &&
        shops.some((s) => s.shopId === notif.shopId)
      ) {
        setSelectedShopId(notif.shopId);
      }
      setNotifOpen(false);
      if (notif.targetPath) router.push(notif.targetPath);
    }
  };

  const handleMarkAllRead = async () => {
    const qs = effectiveNotifShopId
      ? `?shopId=${encodeURIComponent(effectiveNotifShopId)}`
      : '';
    await apiFetch(`/notifications/read-all${qs}`, { method: 'PATCH' }).catch(() => undefined);
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    router.replace('/login');
  };

  const isMessagingRoute =
    pathname === '/messaging' || Boolean(pathname?.startsWith('/messaging/'));
  const hideShellNav = user.role === 'PARTNER';
  const showLabels = mobileOpen ? !mobileCollapsed : expanded;
  const sidebarWidthClass = expanded ? 'lg:w-[216px]' : 'lg:w-[64px]';
  const contentOffsetClass = hideShellNav ? '' : expanded ? 'lg:pl-[216px]' : 'lg:pl-[64px]';
  const headerLeftClass = hideShellNav ? '' : expanded ? 'lg:left-[216px]' : 'lg:left-[64px]';

  return (
    <div
      className={`${
        isMessagingRoute ? 'h-dvh overflow-hidden' : 'min-h-screen'
      } w-full overflow-x-clip overscroll-none bg-porcelain-100`}
    >
      {/* Overlay mobile drawer */}
      {!hideShellNav && mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-forest-950/65 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      {/* Sidebar FIXE, rétractable sur desktop ET sur mobile — sans profil ni déconnexion */}
      {!hideShellNav ? (
      <aside
        aria-label="Navigation principale"
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          if (endX - touchStartXRef.current < -48) {
            setMobileOpen(false);
          }
          touchStartXRef.current = null;
        }}
        className={`no-print overscroll-none fixed inset-y-0 left-0 z-50 flex h-dvh flex-col border-r border-white/[0.07] bg-forest-950 pt-[env(safe-area-inset-top,0px)] text-slate-200 transition-all duration-200 ${sidebarWidthClass} ${mobileOpen
          ? `${mobileCollapsed ? 'w-[68px]' : 'w-64'} translate-x-0 shadow-2xl`
          : 'w-64 -translate-x-full lg:translate-x-0'
          }`}
      >
        {/* Marque dynamique : Logo + Nom de la boutique */}
        <div
          className={`flex h-14 shrink-0 items-center border-b border-white/[0.08] ${!showLabels ? 'justify-center px-2' : 'justify-between px-3'
            }`}
        >
          <Link
            href={navItems[0]?.href || '/'}
            onClick={() => setMobileOpen(false)}
            className={`flex min-w-0 items-center gap-2.5 overflow-hidden ${!showLabels ? 'mx-auto' : ''
              }`}
            title={brandTitle}
          >
            {brandLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={brandLogoUrl}
                alt={brandTitle}
                className="h-9 w-9 shrink-0 rounded-xl border border-white/15 bg-white object-contain p-0.5"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-forest-700 text-xs font-extrabold tracking-tight text-white ring-1 ring-white/15">
                {brandMonogram}
              </span>
            )}
            {showLabels ? (
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold tracking-tight text-white">
                  {brandTitle}
                </p>
                <p className="truncate text-[10px] text-emerald-200/65">{brandSubtitle}</p>
              </div>
            ) : null}
          </Link>
          {mobileOpen && !mobileCollapsed ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
              className="rounded-lg p-1.5 text-emerald-200/70 hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Sélecteur Supervision / Gestion dans le tiroir mobile pour OWNER */}
        {isOwnerLike && mobileOpen && !mobileCollapsed ? (
          <div className="shrink-0 border-b border-white/[0.07] p-2.5 lg:hidden">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-forest-900 p-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => handleSwitchOwnerMode('supervision')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${ownerMode === 'supervision'
                  ? 'bg-limeglow-400 text-forest-950 font-bold'
                  : 'text-emerald-200/75 hover:text-white'
                  }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Supervision
              </button>
              <button
                type="button"
                onClick={() => handleSwitchOwnerMode('management')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${ownerMode === 'management'
                  ? 'bg-limeglow-400 text-forest-950 font-bold'
                  : 'text-emerald-200/75 hover:text-white'
                  }`}
              >
                <Wrench className="h-3.5 w-3.5" />
                Gestion
              </button>
            </div>
          </div>
        ) : null}

        {/* Navigation épurée */}
        <nav className="flex-1 space-y-2.5 overflow-y-auto px-2.5 py-3">
          {groupedNav.map((section) => (
            <div key={section.group} className="space-y-0.5">
              {showLabels ? (
                <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/40">
                  {section.group}
                </p>
              ) : null}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    title={!showLabels ? item.label : undefined}
                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[12.5px] font-medium transition-all ${active
                      ? 'bg-white font-semibold text-forest-950 shadow-xs'
                      : 'text-[#8aa8a2] hover:bg-white/[0.08] hover:text-white'
                      } ${!showLabels ? 'justify-center px-0' : ''}`}
                  >
                    <Icon className={`h-[17px] w-[17px] shrink-0 ${active ? 'text-brand-700' : ''}`} />
                    {showLabels ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bouton d'ouverture/repli desktop ET mobile */}
        <div className="shrink-0 space-y-1 border-t border-white/[0.07] p-2.5">
          <button
            type="button"
            onClick={() => setMobileCollapsed((v) => !v)}
            aria-label={mobileCollapsed ? 'Déplier le menu mobile' : 'Réduire le menu mobile'}
            title={mobileCollapsed ? 'Déplier' : 'Réduire'}
            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-[#8aa8a2] transition hover:bg-white/10 hover:text-white lg:hidden ${mobileCollapsed ? 'justify-center px-0' : ''
              }`}
          >
            {mobileCollapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Réduire</span>
              </>
            )}
          </button>

          {mobileCollapsed ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
              title="Fermer le menu"
              className="flex w-full items-center justify-center rounded-xl py-2 text-xs font-medium text-emerald-200/75 transition hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X className="h-4 w-4 shrink-0" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Replier le menu' : 'Ouvrir le menu'}
            title={expanded ? 'Replier' : 'Déplier le menu'}
            className={`hidden w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-[#8aa8a2] transition hover:bg-white/10 hover:text-white lg:flex ${!expanded ? 'justify-center px-0' : ''
              }`}
          >
            {expanded ? (
              <>
                <ChevronLeft className="h-4 w-4 shrink-0" />
                <span>Réduire</span>
              </>
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
          </button>

          {/* Bouton direct App Mobile (APK Android / Ajouter sur iPhone) */}
          {showLabels ? <InstallAppActions variant="sidebar" /> : null}

          {/* Signe propulsé par Chakir's Entreprise tout en bas du sidebar */}
          {showLabels ? (
            <div className="mt-1.5 px-1 text-center text-[10px] text-white/35">
              Propulsé par <span className="font-semibold text-white/55">Chakir’s Entreprise</span>
            </div>
          ) : (
            <div className="mt-1 text-center text-[9px] font-bold text-white/30" title="Propulsé par Chakir’s Entreprise">
              CE
            </div>
          )}
        </div>
      </aside>
      ) : null}

      {/* Header FIXE Obsidian Emerald — profil cliquable & sélecteur Supervision/Gestion */}
      <header
        className={`no-print fixed left-0 right-0 top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-white/[0.08] bg-forest-950 px-3 pt-[env(safe-area-inset-top,0px)] text-white transition-all duration-200 sm:px-5 ${headerLeftClass}`}
        style={{ height: 'calc(3.5rem + env(safe-area-inset-top, 0px))' }}
      >
        {/* Gauche : Hamburger mobile (ou lien logo si menu masqué) + Titre page active */}
        <div className="flex min-w-0 items-center gap-2">
          {!hideShellNav ? (
            <button
              type="button"
              onClick={() => {
                setMobileCollapsed(false);
                setMobileOpen(true);
              }}
              aria-label="Ouvrir la navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          ) : (
            <Link
              href="/partner"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-forest-700 text-[11px] font-extrabold tracking-tight text-white ring-1 ring-white/15"
              title="Accueil Partenaire"
            >
              SC
            </Link>
          )}

          {!hideShellNav ? (
            <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-limeglow-400 sm:flex">
              <CurrentIcon className="h-4 w-4" />
            </span>
          ) : null}

          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold tracking-tight text-white sm:text-sm">
              {pageTitle}
            </p>
            <p className="hidden truncate text-[11px] text-emerald-200/65 md:block">
              {brandTitle}
              {user.role === 'AGENT' && activeOperator ? ` · Op. ${activeOperator.firstName}` : ''}
            </p>
          </div>
        </div>

        {/* Droite : Mode Supervision/Gestion (OWNER), Boutique, Réseau, Notifications, Profil */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Sélecteur Mode Supervision / Mode Gestion pour Propriétaire */}
          {isOwnerLike ? (
            <div
              role="group"
              aria-label="Mode de travail propriétaire"
              className="hidden items-center rounded-full border border-white/10 bg-forest-800/80 p-0.5 text-[11px] font-semibold md:inline-flex"
            >
              <button
                type="button"
                onClick={() => handleSwitchOwnerMode('supervision')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${ownerMode === 'supervision'
                  ? 'bg-white text-forest-950 font-bold shadow-xs'
                  : 'text-[#8aa8a2] hover:text-white'
                  }`}
              >
                <Eye className="h-3 w-3" />
                <span>Supervision</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchOwnerMode('management')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${ownerMode === 'management'
                  ? 'bg-white text-forest-950 font-bold shadow-xs'
                  : 'text-[#8aa8a2] hover:text-white'
                  }`}
              >
                <Wrench className="h-3 w-3" />
                <span>Gestion</span>
              </button>
            </div>
          ) : null}

          {/* Sélecteur de boutique (OWNER) */}
          {isOwnerLike && shops.length > 0 ? (
            <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-forest-800/90 py-1 pl-2 pr-2.5 text-xs font-semibold text-white hover:border-limeglow-400/60 sm:py-1.5 sm:pl-2.5 sm:pr-3">
              {brandLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brandLogoUrl}
                  alt={brandTitle}
                  className="h-4 w-4 shrink-0 rounded-full border border-white/20 bg-white object-contain"
                />
              ) : null}
              <label htmlFor="shop-selector" className="sr-only">
                Sélectionner une boutique
              </label>
              <select
                id="shop-selector"
                value={selectedShopId}
                onChange={(e) => setSelectedShopId(e.target.value)}
                className="max-w-[105px] truncate bg-transparent font-semibold text-white focus:outline-none sm:max-w-[165px]"
              >
                {ownerMode === 'supervision' ? (
                  <option value="ALL" className="bg-forest-900 text-white">
                    Toutes (Consolidé)
                  </option>
                ) : null}
                {shops.map((s) => (
                  <option key={s.shopId} value={s.shopId} className="bg-forest-900 text-white">
                    {s.shopName} {s.status !== 'ACTIVE' ? `(${s.status})` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => {
                  const next = !o;
                  if (next) void refreshPushServerStatus();
                  return next;
                });
                setProfileOpen(false);
              }}
              aria-label="Centre de notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-forest-800 text-emerald-100 ring-1 ring-white/10 transition hover:bg-forest-700"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-forest-950">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </button>

            {notifOpen ? (
              <div
                className="fixed inset-x-3 z-50 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80"
                style={{ top: 'calc(3.75rem + env(safe-area-inset-top, 0px))' }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-xs font-bold text-slate-900">
                      Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                    </h3>
                    {activeNotifShopName ? (
                      <p className="truncate text-[10px] font-semibold text-brand-700">
                        Boutique : {activeNotifShopName}
                      </p>
                    ) : isOwnerLike && shops.length > 1 ? (
                      <p className="truncate text-[10px] text-slate-500">
                        Toutes les boutiques
                      </p>
                    ) : null}
                  </div>
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Tout lire
                    </button>
                  ) : null}
                </div>

                {/* Contrôle Web Push multi-espaces (téléphone / app fermée) */}
                <div className="border-b border-slate-100 bg-porcelain-50 px-3.5 py-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                      <BellRing
                        className={`h-3.5 w-3.5 shrink-0 ${
                          pushStatus === 'enabled' ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      />
                      {pushStatus === 'enabled'
                        ? 'Alertes téléphone actives'
                        : pushStatus === 'denied'
                          ? 'Notifications bloquées'
                          : pushStatus === 'ios_install_required'
                            ? 'iPhone : installer l’app d’abord'
                            : pushStatus === 'unsupported'
                              ? 'Push indisponible ici'
                              : 'Recevoir hors de l’app'}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {pushStatus === 'enabled' ? (
                        <>
                          {pushServerInfo && !pushServerInfo.currentDeviceRegistered ? (
                            <button
                              type="button"
                              disabled={pushBusy}
                              onClick={handleEnablePush}
                              className="rounded-lg bg-forest-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-forest-800 disabled:opacity-50"
                            >
                              {pushBusy ? '…' : 'Synchroniser'}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={handleTestPush}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Tester
                          </button>
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={handleDisablePush}
                            className="rounded-lg px-2 py-1 text-[10px] font-semibold text-slate-500 hover:bg-slate-200/70 disabled:opacity-50"
                          >
                            Couper
                          </button>
                        </>
                      ) : pushStatus === 'prompt' || pushStatus === 'ios_install_required' ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={handleEnablePush}
                          className="rounded-lg bg-forest-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-forest-800 disabled:opacity-50"
                        >
                          {pushBusy ? '…' : 'Activer'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {pushFeedback ? (
                    <p className="mt-1 text-[10px] font-medium text-brand-700">{pushFeedback}</p>
                  ) : pushServerInfo?.lastError ? (
                    <p className="mt-1 text-[10px] font-medium text-rose-600">
                      Dernière erreur Push : {pushServerInfo.lastError}
                    </p>
                  ) : pushStatus === 'enabled' && pushServerInfo ? (
                    <p className="mt-1 text-[10px] text-slate-500">
                      {pushServerInfo.currentDeviceRegistered
                        ? `Appareil enregistré (${pushServerInfo.activeCount} actif(s) sur ce compte).`
                        : 'Non encore synchronisé — cliquez Activer/Tester.'}
                    </p>
                  ) : pushStatus === 'denied' ? (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Autorisez les notifications dans les réglages du navigateur pour ShopControl.
                    </p>
                  ) : pushStatus === 'ios_install_required' ? (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Touchez Partager → Sur l’écran d’accueil pour recevoir les alertes avec sonnerie.
                    </p>
                  ) : null}
                </div>
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">
                      {activeNotifShopName
                        ? `Aucune notification pour ${activeNotifShopName}.`
                        : 'Aucune notification pour le moment.'}
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleMarkRead(n)}
                        className={`block w-full px-4 py-2.5 text-left transition hover:bg-slate-50 ${!n.isRead ? 'bg-brand-50/50' : ''
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-bold ${n.priority === 'URGENT'
                              ? 'text-rose-700'
                              : n.priority === 'WARNING'
                                ? 'text-amber-700'
                                : 'text-slate-900'
                              }`}
                          >
                            {n.title}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {n.shopName ? (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {n.shopName}
                              </span>
                            ) : null}
                            {!n.isRead ? (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" />
                            ) : null}
                          </div>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Menu Profil cliquable dans le Header (Profil, Paramètres, Déconnexion) */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen((o) => !o);
                setNotifOpen(false);
              }}
              aria-label="Menu profil utilisateur"
              aria-expanded={profileOpen}
              className="flex items-center gap-1.5 rounded-full bg-forest-800 py-1 pl-1 pr-2 text-left ring-1 ring-white/15 transition hover:bg-forest-700"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest-950 text-[11px] font-bold text-limeglow-400 ring-1 ring-limeglow-400/50">
                {initials || 'U'}
              </span>
              <span className="hidden max-w-[100px] truncate text-xs font-semibold text-white sm:inline">
                {user.fullName.split(' ')[0]}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-emerald-200/70" />
            </button>

            {profileOpen ? (
              <div
                className="fixed inset-x-3 z-50 rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-60"
                style={{ top: 'calc(3.75rem + env(safe-area-inset-top, 0px))' }}
              >
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <p className="truncate text-xs font-bold text-slate-900">{user.fullName}</p>
                  <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                  <span className="mt-1 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                    {USER_ROLE_LABELS[user.role]}
                  </span>
                </div>

                {/* Switch rapide mobile Supervision / Gestion dans le menu profil également */}
                {isOwnerLike ? (
                  <div className="border-b border-slate-100 p-2 md:hidden">
                    <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Mode d’affichage
                    </p>
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          handleSwitchOwnerMode('supervision');
                        }}
                        className={`rounded-lg py-1.5 ${ownerMode === 'supervision'
                          ? 'bg-forest-900 text-white'
                          : 'text-slate-600'
                          }`}
                      >
                        Supervision
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          handleSwitchOwnerMode('management');
                        }}
                        className={`rounded-lg py-1.5 ${ownerMode === 'management'
                          ? 'bg-forest-900 text-white'
                          : 'text-slate-600'
                          }`}
                      >
                        Gestion
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="py-1">
                  {profileHref !== settingsHref ? (
                    <>
                      <Link
                        href={profileHref}
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
                      >
                        <User className="h-4 w-4 text-slate-400" />
                        <span>Mon profil</span>
                      </Link>
                      <Link
                        href={settingsHref}
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
                      >
                        <Settings className="h-4 w-4 text-slate-400" />
                        <span>Paramètres</span>
                      </Link>
                    </>
                  ) : (
                    <Link
                      href={settingsHref}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
                    >
                      <Settings className="h-4 w-4 text-slate-400" />
                      <span>Paramètres du compte</span>
                    </Link>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-1">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Déconnexion</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Contenu principal décalé sous le header fixe (pt-14 + safe-area) et à droite du sidebar fixe */}
      <div
        className={`flex min-w-0 flex-col transition-all duration-200 ${
          isMessagingRoute ? 'h-dvh overflow-hidden' : 'min-h-screen'
        } ${contentOffsetClass}`}
        style={{
          paddingTop: 'calc(3.5rem + env(safe-area-inset-top, 0px))',
          ...(isMessagingRoute && viewportHeightPx !== null ? { height: `${viewportHeightPx}px` } : {}),
        }}
      >
        {/* Bandeaux d'alertes + Entête Obsidian Emerald présente sur TOUTES les pages */}
        <div className="no-print">
          {visibleAnnouncements.slice(0, 1).map((ann) => (
            <div
              key={ann.id}
              className={`flex items-center justify-between gap-3 px-4 py-2 text-xs font-medium lg:px-6 ${ann.priority === 'URGENT'
                ? 'bg-rose-600 text-white'
                : ann.priority === 'WARNING'
                  ? 'bg-amber-400 text-forest-950'
                  : 'bg-brand-700 text-white'
                }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Megaphone className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  <strong>{ann.title} :</strong> {ann.body}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedAnn((prev) => [...prev, ann.id])}
                aria-label="Masquer l’annonce"
                className="rounded-lg p-1 hover:bg-black/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {(pushStatus === 'prompt' || pushStatus === 'ios_install_required') &&
          !pushPromptDismissed ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950 px-4 py-2 text-xs text-emerald-50 lg:px-6">
              <div className="flex min-w-0 items-center gap-2">
                <BellRing className="h-4 w-4 shrink-0 text-limeglow-400" />
                <span className="truncate">
                  {pushStatus === 'ios_install_required'
                    ? 'iPhone : ajoutez ShopControl sur l’écran d’accueil pour recevoir les messages & commandes même app fermée.'
                    : 'Activez les alertes téléphone pour recevoir vos messages et commandes même hors de l’application.'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {pushStatus === 'prompt' ? (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleEnablePush}
                    className="rounded-full bg-limeglow-400 px-3 py-1 text-[11px] font-extrabold text-forest-950 hover:bg-limeglow-300 disabled:opacity-60"
                  >
                    {pushBusy ? 'Activation…' : 'Activer'}
                  </button>
                ) : pushStatus === 'ios_install_required' ? (
                  <button
                    type="button"
                    onClick={openIosGuide}
                    className="rounded-full bg-limeglow-400 px-3 py-1 text-[11px] font-extrabold text-forest-950 hover:bg-limeglow-300"
                  >
                    Ajouter à l’écran
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={dismissPushPrompt}
                  aria-label="Plus tard"
                  className="rounded-lg p-1 text-emerald-200/70 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : null}

          {user.mustSetupTwoFactor ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-forest-950 lg:px-6">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Sécurité Super Admin : activez la double authentification (2FA).
              </span>
              <Link
                href="/setup-2fa"
                className="rounded-full bg-forest-900 px-3 py-1 text-xs font-semibold text-white hover:bg-forest-800"
              >
                Configurer le 2FA
              </Link>
            </div>
          ) : null}

          {supportGrantId ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-600 px-4 py-2 text-xs font-medium text-white lg:px-6">
              <span>Mode accès d’assistance exceptionnel actif (lecture seule).</span>
              <button
                type="button"
                onClick={() => {
                  setSupportGrantId(null);
                  router.push('/admin/security');
                }}
                className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold hover:bg-white/25"
              >
                Quitter support
              </button>
            </div>
          ) : null}

          {isPendingVerification ? (
            <Link
              href="/owner/subscription"
              role="status"
              className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/95 px-4 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100/80 lg:px-6"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span className="truncate">
                  En vérification de l’abonnement — accès en lecture seule en attendant la confirmation du paiement.
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-bold underline">Détails</span>
            </Link>
          ) : isSuspended ? (
            <div
              role="alert"
              className="flex items-center gap-2 bg-rose-600 px-4 py-2 text-xs font-semibold text-white lg:px-6"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Lecture seule : ce compte ou cette boutique est suspendu(e)
                {merchant?.statusReason ? ` — ${merchant.statusReason}` : '.'}
              </span>
            </div>
          ) : isPastDue ? (
            <div
              role="alert"
              className="flex items-center gap-2 bg-amber-400 px-4 py-2 text-xs font-semibold text-forest-950 lg:px-6"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Abonnement en délai de grâce (Impayé) : régularisez avant suspension.</span>
            </div>
          ) : null}

          {hideHero ? null : hero ? (
            <div className="obsidian-hero px-4 pb-5 pt-4 text-white sm:px-5 lg:px-6">{hero}</div>
          ) : (
            <div className="obsidian-hero px-3.5 py-3.5 text-white sm:px-5 sm:py-4 lg:px-6">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
                <div className="min-w-0">
                  <h1 className="line-clamp-2 text-base font-extrabold tracking-tight text-white sm:truncate sm:text-xl">
                    {title || pageTitle}
                  </h1>
                  {subtitle ? (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-emerald-200/75 sm:text-xs">
                      {subtitle}
                    </p>
                  ) : null}
                </div>
                {headerActions ? (
                  <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:gap-2">
                    {headerActions}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Zone principale scrollable */}
        <main
          className={`w-full min-w-0 flex-1 overscroll-none ${
            isMessagingRoute
              ? `min-h-0 overflow-hidden p-1.5 sm:p-4 ${keyboardVisible ? 'pb-1.5' : 'pb-[calc(4rem+env(safe-area-inset-bottom))]'} lg:pb-4`
              : `overflow-x-clip p-2.5 sm:p-5 ${hideShellNav ? 'pb-8 sm:pb-12' : 'pb-20 sm:pb-24'} lg:p-6 lg:pb-8`
          }`}
        >
          {children}
        </main>

        {/* Dock mobile natif fixé en bas (< lg) — masqué lorsque le rôle dispose déjà d'une navigation accueil autonome */}
        {!hideShellNav ? (
          <nav
            aria-label="Navigation rapide mobile"
            className={`no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/10 bg-forest-950 px-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 text-[10px] font-semibold text-[#8aa8a2] transition-all duration-200 ease-out lg:hidden ${keyboardVisible ? 'translate-y-full pointer-events-none opacity-0 invisible' : 'translate-y-0 opacity-100 visible'
              }`}
          >
            {mobileDockItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1 transition ${active ? 'bg-white text-forest-950 font-bold' : 'hover:text-white'
                    }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="max-w-full truncate">{item.shortLabel || item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileCollapsed(false);
                setMobileOpen(true);
              }}
              className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1 hover:text-white"
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span>Menu</span>
            </button>
          </nav>
        ) : null}
      </div>

      {/* MODAL D'ALERTE CENTRALE INTERACTIVE (Impossible à rater pour Propriétaire et Agents) */}
      {activeAlert ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-forest-950/80 backdrop-blur-md animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-lg rounded-3xl border border-limeglow-400/40 bg-forest-900 p-6 text-white shadow-2xl ring-1 ring-white/10 sm:p-7">
            {/* Bouton fermeture */}
            <button
              type="button"
              onClick={() => handleDismissAlert(activeAlert)}
              aria-label="Fermer l'alerte"
              className="absolute right-4 top-4 rounded-xl p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            {confirmSuccessMsg ? (
              <div className="py-8 text-center animate-in zoom-in-95 duration-200">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-limeglow-400 ring-2 ring-limeglow-400/40">
                  <CheckCircle2 className="h-10 w-10" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-white">Action effectuée !</h3>
                <p className="mt-1 text-sm text-emerald-100/90">{confirmSuccessMsg}</p>
              </div>
            ) : (
              <div>
                <div className="flex items-start gap-4">
                  {/* Icône animée */}
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-limeglow-400/20 text-limeglow-300 ring-2 ring-limeglow-400/40">
                    <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-limeglow-400 opacity-75"></span>
                      <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-limeglow-400"></span>
                    </span>
                    {activeAlert.type === 'ONLINE_ORDER' || activeAlert.type === 'ORDER' ? (
                      <ShoppingBag className="h-7 w-7" />
                    ) : activeAlert.type === 'TRANSFER' ? (
                      <ArrowLeftRight className="h-7 w-7" />
                    ) : activeAlert.type === 'STOCK' ? (
                      <Boxes className="h-7 w-7" />
                    ) : activeAlert.type === 'CASH_FINANCE' ? (
                      <Banknote className="h-7 w-7" />
                    ) : (
                      <Bell className="h-7 w-7" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 pr-6">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-limeglow-400/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-limeglow-300 ring-1 ring-limeglow-400/30">
                        {activeAlert.type === 'ONLINE_ORDER' || activeAlert.type === 'ORDER'
                          ? '⚡ COMMANDE VITRINE QR REÇUE'
                          : activeAlert.type === 'TRANSFER'
                            ? '📦 DEMANDE DE TRANSFERT DE STOCK'
                            : activeAlert.type === 'STOCK'
                              ? '🚨 ALERTE RUPTURE DE STOCK'
                              : activeAlert.type === 'CASH_FINANCE'
                                ? '💵 ALERTE CAISSE'
                                : '🔔 ALERTE PRIORITAIRE'}
                      </span>
                      {activeAlert.shopName ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white">
                          <Store className="h-3 w-3 text-limeglow-300" />
                          {activeAlert.shopName}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-2 text-lg font-extrabold tracking-tight text-white sm:text-xl">
                      {activeAlert.title}
                    </h3>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-sm font-medium leading-relaxed text-emerald-50">
                    {activeAlert.message}
                  </p>
                  <p className="mt-2 text-[11px] font-semibold text-emerald-200/60">
                    Arrivée à l'instant · Visible sur tous les écrans
                  </p>
                </div>

                {/* Boutons d'action adaptés */}
                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={() => handleDismissAlert(activeAlert)}
                    className="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                  >
                    Traiter plus tard (Échap)
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAlertMarkAsRead(activeAlert)}
                    className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-white/15 hover:text-white"
                  >
                    Marquer comme lu
                  </button>

                  {/* Bouton de confirmation en 1 clic pour commandes */}
                  {(activeAlert.type === 'ONLINE_ORDER' || activeAlert.type === 'ORDER') &&
                    activeAlert.targetPath?.includes('orderId=') ? (
                    <button
                      type="button"
                      disabled={isConfirmingOrder}
                      onClick={() => handleDirectConfirmOrder(activeAlert)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-limeglow-400 px-5 py-2.5 text-xs font-extrabold text-forest-950 shadow-lime transition hover:bg-limeglow-300 disabled:opacity-50"
                    >
                      {isConfirmingOrder ? (
                        <span>Validation en cours...</span>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4 stroke-[2.5]" />
                          <span>Confirmer en 1 clic</span>
                        </>
                      )}
                    </button>
                  ) : null}

                  {activeAlert.targetPath ? (
                    <button
                      type="button"
                      onClick={() => handleOpenAlertTarget(activeAlert)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-forest-950 shadow-sm transition hover:bg-emerald-50"
                    >
                      <span>Ouvrir la page</span>
                      <ChevronRight className="h-3.5 w-3.5 stroke-[2.5]" />
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
