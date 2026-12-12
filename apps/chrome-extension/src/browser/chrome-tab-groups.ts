import type { BrowserGroup, TabGroupColor } from '@tabmind/core';

const VALID_COLORS = new Set<TabGroupColor>([
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
]);

export function normalizeGroupColor(color: string | undefined): TabGroupColor {
  if (color && VALID_COLORS.has(color as TabGroupColor)) {
    return color as TabGroupColor;
  }
  return 'grey';
}

export function mapChromeGroupToBrowserGroup(group: chrome.tabGroups.TabGroup): BrowserGroup {
  return {
    id: group.id,
    windowId: group.windowId,
    title: group.title ?? '',
    color: normalizeGroupColor(group.color),
    collapsed: group.collapsed,
  };
}
