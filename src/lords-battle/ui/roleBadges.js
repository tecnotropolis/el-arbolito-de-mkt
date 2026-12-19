/**
 * Official Vector SVG Role Badges for LORDS CHRISTMAS BATTLE (6 MOBA Roles).
 */
export const ROLE_META = {
  Tanque: {
    id: 'Tanque',
    label: 'Tanque',
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L4 5.5v6.2c0 5 3.4 9.3 8 10.8 4.6-1.5 8-5.8 8-10.8V5.5L12 2z"/><path d="M12 6.5v11.2" opacity="0.65"/></svg>`,
  },
  Combatiente: {
    id: 'Combatiente',
    label: 'Combatiente',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/></svg>`,
  },
  Asesino: {
    id: 'Asesino',
    label: 'Asesino',
    color: '#C084FC',
    bg: 'rgba(192, 132, 252, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 3L9.5 12.5"/><path d="M14.5 3H19v4.5"/><path d="M5 19l4.5-4.5"/><path d="M7.5 12.5l4 4"/><path d="M4 20l2-2"/></svg>`,
  },
  Mago: {
    id: 'Mago',
    label: 'Mago',
    color: '#00E5FF',
    bg: 'rgba(0, 229, 255, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 6.2L21 10.5l-6.6 2.3L12 19l-2.4-6.2L3 10.5l6.6-2.3L12 2z"/><circle cx="12" cy="10.5" r="2" fill="currentColor"/></svg>`,
  },
  Tirador: {
    id: 'Tirador',
    label: 'Tirador',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  },
  Soporte: {
    id: 'Soporte',
    label: 'Soporte',
    color: '#4ADE80',
    bg: 'rgba(74, 222, 128, 0.16)',
    svg: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.4-9-8.8C1.5 8.8 3.8 5 7.5 5c2.1 0 3.7 1.2 4.5 2.6C12.8 6.2 14.4 5 16.5 5 20.2 5 22.5 8.8 21 12.2 19 16.6 12 21 12 21z"/><path d="M12 9v6M9 12h6"/></svg>`,
  },
};

export const ROLE_ORDER = ['Todos', 'Tanque', 'Combatiente', 'Asesino', 'Mago', 'Tirador', 'Soporte'];

export function renderRoleBadgeHtml(role, subrole = '') {
  const m = ROLE_META[role] || ROLE_META.Combatiente;
  return `
    <span class="lcb-role-badge" style="--rb-col:${m.color};--rb-bg:${m.bg}">
      <span class="lcb-role-badge__ico" aria-hidden="true">${m.svg}</span>
      <span>${m.label}${subrole ? ` · ${subrole}` : ''}</span>
    </span>
  `;
}
