'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiRequest } from '@/lib/api';

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () => apiRequest<{ unreadCount: number }>('/notifications')
      .then((result) => { if (active) setUnreadCount(result.unreadCount); })
      .catch(() => { if (active) setUnreadCount(0); });
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <Link
      className="notification-bell"
      href="/mon-espace/notifications"
      aria-label={unreadCount ? `Notifications, ${unreadCount} non lue${unreadCount === 1 ? '' : 's'}` : 'Notifications'}
      title="Notifications"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </svg>
      {unreadCount > 0 && <span className="notification-bell-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </Link>
  );
}
