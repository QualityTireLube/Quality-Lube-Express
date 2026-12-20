// Auto Sticker implies read access to both lists. Keep action permissions separate.
module.exports = function access(profile, listed) {
  if (profile?.status !== 'approved') return {}
  const tabs = Array.isArray(profile.allowedTabs) ? profile.allowedTabs : []
  const manage = listed && profile.role === 'admin'
  const auto = tabs.includes('auto-sticker-tab')
  const oil = manage || auto
  return {
    orders: oil || (listed && tabs.includes('ro-status-tab')),
    oil,
    submit: listed && oil,
    toggle: manage,
    print: manage
  }
}
