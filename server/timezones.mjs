// Windows 时区 ID → IANA 时区名（与原 .144ET TimeZoneMap.cs 同一清单，共 144 条）。
// 显示时区按 Windows 清单选择并存储，浏览器 Intl 只认 IANA，故列表同时提供 ianaId 供换算。
const ZONES = [
  ['Dateline Standard Time', 'Pacific/Kiritimati', 'Dateline Standard Time'],
  ['UTC-11', 'Etc/GMT+11', 'UTC-11'],
  ['Aleutian Standard Time', 'America/Adak', 'Aleutian Standard Time'],
  ['Hawaiian Standard Time', 'Pacific/Honolulu', '夏威夷标准时间'],
  ['Marquesas Standard Time', 'Pacific/Marquesas', 'Marquesas Standard Time'],
  ['Alaskan Standard Time', 'America/Anchorage', '阿拉斯加标准时间'],
  ['UTC-09', 'Etc/GMT+9', 'UTC-09'],
  ['Pacific Standard Time (Mexico)', 'America/Tijuana', 'Pacific Standard Time (Mexico)'],
  ['UTC-08', 'Etc/GMT+8', 'UTC-08:00'],
  ['Pacific Standard Time', 'America/Los_Angeles', '美国太平洋时间（洛杉矶）'],
  ['US Mountain Standard Time', 'America/Phoenix', 'US Mountain Standard Time'],
  ['Mountain Standard Time (Mexico)', 'America/Chihuahua', 'Mountain Standard Time (Mexico)'],
  ['Mountain Standard Time', 'America/Denver', '美国山地时间（丹佛）'],
  ['Central America Standard Time', 'America/Guatemala', 'Central America Standard Time'],
  ['Central Standard Time', 'America/Chicago', '美国中部时间（芝加哥）'],
  ['Easter Island Standard Time', 'Pacific/Easter', 'Easter Island Standard Time'],
  ['Central Standard Time (Mexico)', 'America/Mexico_City', 'Central Standard Time (Mexico)'],
  ['Canada Central Standard Time', 'America/Regina', 'Canada Central Standard Time'],
  ['SA Pacific Standard Time', 'America/Bogota', 'SA Pacific Standard Time'],
  ['Eastern Standard Time (Mexico)', 'America/Cancun', 'Eastern Standard Time (Mexico)'],
  ['Eastern Standard Time', 'America/New_York', '美国东部时间（纽约）'],
  ['Haiti Standard Time', 'America/Port-au-Prince', 'Haiti Standard Time'],
  ['Cuba Standard Time', 'America/Havana', 'Cuba Standard Time'],
  ['US Eastern Standard Time', 'America/Indiana/Indianapolis', 'US Eastern Standard Time'],
  ['Turks And Caicos Standard Time', 'America/Grand_Turk', 'Turks And Caicos Standard Time'],
  ['Paraguay Standard Time', 'America/Asuncion', 'Paraguay Standard Time'],
  ['Atlantic Standard Time', 'America/Halifax', 'Atlantic Standard Time'],
  ['Venezuela Standard Time', 'America/Caracas', 'Venezuela Standard Time'],
  ['Central Brazilian Standard Time', 'America/Cuiaba', 'Central Brazilian Standard Time'],
  ['SA Western Standard Time', 'America/La_Paz', 'SA Western Standard Time'],
  ['Pacific SA Standard Time', 'America/Santiago', 'Pacific SA Standard Time'],
  ['Newfoundland Standard Time', 'America/St_Johns', 'Newfoundland Standard Time'],
  ['Tocantins Standard Time', 'America/Araguaina', 'Tocantins Standard Time'],
  ['E. South America Standard Time', 'America/Sao_Paulo', 'E. South America Standard Time'],
  ['SA Eastern Standard Time', 'America/Cayenne', 'SA Eastern Standard Time'],
  ['Argentina Standard Time', 'America/Buenos_Aires', 'Argentina Standard Time'],
  ['Greenland Standard Time', 'America/Nuuk', 'Greenland Standard Time'],
  ['Montevideo Standard Time', 'America/Montevideo', 'Montevideo Standard Time'],
  ['Saint Pierre Standard Time', 'America/Miquelon', 'Saint Pierre Standard Time'],
  ['Bahia Standard Time', 'America/Bahia', 'Bahia Standard Time'],
  ['UTC-02', 'Etc/GMT+2', 'UTC-02'],
  ['Mid-Atlantic Standard Time', 'Etc/GMT+2', 'Mid-Atlantic Standard Time'],
  ['Azores Standard Time', 'Atlantic/Azores', 'Azores Standard Time'],
  ['Cape Verde Standard Time', 'Atlantic/Cape_Verde', 'Cape Verde Standard Time'],
  ['UTC', 'UTC', '协调世界时（UTC）'],
  ['GMT Standard Time', 'Europe/London', '格林尼治标准时间（伦敦/都柏林）'],
  ['Greenwich Standard Time', 'Africa/Abidjan', 'Greenwich Standard Time'],
  ['W. Europe Standard Time', 'Europe/Berlin', '中西欧标准时间（柏林/罗马）'],
  ['Central Europe Standard Time', 'Europe/Budapest', 'Central Europe Standard Time'],
  ['Romance Standard Time', 'Europe/Paris', '中欧标准时间（巴黎/马德里）'],
  ['Morocco Standard Time', 'Africa/Casablanca', 'Morocco Standard Time'],
  ['W. Central Africa Standard Time', 'Africa/Lagos', 'W. Central Africa Standard Time'],
  ['Namibia Standard Time', 'Africa/Windhoek', 'Namibia Standard Time'],
  ['AUS Central Standard Time', 'Australia/Darwin', 'AUS Central Standard Time'],
  ['Central Pacific Standard Time', 'Pacific/Guadalcanal', 'Central Pacific Standard Time'],
  ['AUS Eastern Standard Time', 'Australia/Sydney', '澳大利亚东部时间（悉尼）'],
  ['Tasmania Standard Time', 'Australia/Hobart', 'Tasmania Standard Time'],
  ['Central Canadian Standard Time', 'America/Winnipeg', 'Central Canadian Standard Time'],
  ['GTB Standard Time', 'Europe/Bucharest', '希腊/土耳其标准时间'],
  ['Middle East Standard Time', 'Asia/Beirut', 'Middle East Standard Time'],
  ['Egypt Standard Time', 'Africa/Cairo', '埃及标准时间（开罗）'],
  ['Syria Standard Time', 'Asia/Damascus', 'Syria Standard Time'],
  ['E. Europe Standard Time', 'Europe/Chisinau', 'E. Europe Standard Time'],
  ['South Africa Standard Time', 'Africa/Johannesburg', '南非标准时间'],
  ['FLE Standard Time', 'Europe/Helsinki', 'FLE Standard Time'],
  ['Turkey Standard Time', 'Europe/Istanbul', 'Turkey Standard Time'],
  ['Israel Standard Time', 'Asia/Jerusalem', '以色列标准时间'],
  ['Jordan Standard Time', 'Asia/Amman', 'Jordan Standard Time'],
  ['Arabic Standard Time', 'Asia/Baghdad', 'Arabic Standard Time'],
  ['Kaliningrad Standard Time', 'Europe/Kaliningrad', 'Kaliningrad Standard Time'],
  ['Arabian Standard Time', 'Asia/Dubai', '阿拉伯标准时间'],
  ['Azerbaijan Standard Time', 'Asia/Baku', 'Azerbaijan Standard Time'],
  ['Russian Standard Time', 'Europe/Moscow', '俄罗斯标准时间（莫斯科）'],
  ['Mauritius Standard Time', 'Indian/Mauritius', 'Mauritius Standard Time'],
  ['Georgian Standard Time', 'Asia/Tbilisi', 'Georgian Standard Time'],
  ['Caucasus Standard Time', 'Asia/Yerevan', 'Caucasus Standard Time'],
  ['Afghanistan Standard Time', 'Asia/Kabul', 'Afghanistan Standard Time'],
  ['Pakistan Standard Time', 'Asia/Karachi', '巴基斯坦标准时间'],
  ['West Asia Standard Time', 'Asia/Tashkent', 'West Asia Standard Time'],
  ['India Standard Time', 'Asia/Kolkata', '印度标准时间'],
  ['Sri Lanka Standard Time', 'Asia/Colombo', 'Sri Lanka Standard Time'],
  ['Nepal Standard Time', 'Asia/Kathmandu', 'Nepal Standard Time'],
  ['Central Asia Standard Time', 'Asia/Almaty', '中亚东部标准时间'],
  ['Bangladesh Standard Time', 'Asia/Dhaka', 'Bangladesh Standard Time'],
  ['Myanmar Standard Time', 'Asia/Yangon', 'Myanmar Standard Time'],
  ['SE Asia Standard Time', 'Asia/Bangkok', '东南亚标准时间（曼谷）'],
  ['N. Central Asia Standard Time', 'Asia/Novosibirsk', 'N. Central Asia Standard Time'],
  ['China Standard Time', 'Asia/Shanghai', '中国标准时间（北京）'],
  ['North Asia Standard Time', 'Asia/Krasnoyarsk', 'North Asia Standard Time'],
  ['Singapore Standard Time', 'Asia/Singapore', '新加坡标准时间'],
  ['W. Australia Standard Time', 'Australia/Perth', 'W. Australia Standard Time'],
  ['Taipei Standard Time', 'Asia/Taipei', '台北标准时间'],
  ['Ulaanbaatar Standard Time', 'Asia/Ulaanbaatar', 'Ulaanbaatar Standard Time'],
  ['North Asia East Standard Time', 'Asia/Irkutsk', 'North Asia East Standard Time'],
  ['Korea Standard Time', 'Asia/Seoul', '首尔标准时间'],
  ['Japan Standard Time', 'Asia/Tokyo', 'Japan Standard Time'],
  ['Tokyo Standard Time', 'Asia/Tokyo', '东京标准时间'],
  ['Yakutsk Standard Time', 'Asia/Yakutsk', 'Yakutsk Standard Time'],
  ['Cent. Pacific Standard Time', 'Pacific/Guam', 'Cent. Pacific Standard Time'],
  ['E. Australia Standard Time', 'Australia/Brisbane', 'E. Australia Standard Time'],
  ['Vladivostok Standard Time', 'Asia/Vladivostok', 'Vladivostok Standard Time'],
  ['West Pacific Standard Time', 'Pacific/Port_Moresby', 'West Pacific Standard Time'],
  ['Magadan Standard Time', 'Asia/Magadan', 'Magadan Standard Time'],
  ['Kamchatka Standard Time', 'Asia/Kamchatka', 'Kamchatka Standard Time'],
  ['Line Islands Standard Time', 'Pacific/Kiritimati', 'Line Islands Standard Time'],
  ['Samoa Standard Time', 'Pacific/Apia', 'Samoa Standard Time'],
  ['Fiji Standard Time', 'Pacific/Fiji', 'Fiji Standard Time'],
  ['Tonga Standard Time', 'Pacific/Tongatapu', 'Tonga Standard Time'],
  ['New Zealand Standard Time', 'Pacific/Auckland', '新西兰标准时间（奥克兰）'],
  ['Ekaterinburg Standard Time', 'Asia/Yekaterinburg', 'Ekaterinburg Standard Time'],
  ['Lord Howe Standard Time', 'Australia/Lord_Howe', 'Lord Howe Standard Time'],
  ['Norfolk Standard Time', 'Pacific/Norfolk', 'Norfolk Standard Time'],
  ['Chatham Islands Standard Time', 'Pacific/Chatham', 'Chatham Islands Standard Time'],
  ['UTC+12', 'Etc/GMT-12', 'UTC+12'],
  ['UTC+13', 'Etc/GMT-13', 'UTC+13'],
  ['UTC-12', 'Etc/GMT+12', 'UTC-12'],
  ['Qyzylorda Standard Time', 'Asia/Qyzylorda', 'Qyzylorda Standard Time'],
  ['Iran Standard Time', 'Asia/Tehran', '伊朗标准时间'],
  ['Omsk Standard Time', 'Asia/Omsk', 'Omsk Standard Time'],
  ['Sakhalin Standard Time', 'Asia/Sakhalin', 'Sakhalin Standard Time'],
  ['Srednekolymsk Standard Time', 'Asia/Srednekolymsk', 'Srednekolymsk Standard Time'],
  ['Volgograd Standard Time', 'Europe/Volgograd', 'Volgograd Standard Time'],
  ['Astrakhan Standard Time', 'Europe/Astrakhan', 'Astrakhan Standard Time'],
  ['Saratov Standard Time', 'Europe/Saratov', 'Saratov Standard Time'],
  ['Ulyanovsk Standard Time', 'Europe/Ulyanovsk', 'Ulyanovsk Standard Time'],
  ['Altai Standard Time', 'Asia/Barnaul', 'Altai Standard Time'],
  ['Tomsk Standard Time', 'Asia/Tomsk', 'Tomsk Standard Time'],
  ['Transbaikal Standard Time', 'Asia/Chita', 'Transbaikal Standard Time'],
  ['North Korea Standard Time', 'Asia/Pyongyang', 'North Korea Standard Time'],
  ['Yukon Standard Time', 'America/Whitehorse', 'Yukon Standard Time'],
  ['Magallanes Standard Time', 'America/Punta_Arenas', 'Magallanes Standard Time'],
  ['Sao Tome Standard Time', 'Africa/Sao_Tome', 'Sao Tome Standard Time'],
  ['Central European Standard Time', 'Europe/Warsaw', '中欧标准时间（布拉格）'],
  ['West Bank Standard Time', 'Asia/Hebron', 'West Bank Standard Time'],
  ['Sudan Standard Time', 'Africa/Khartoum', 'Sudan Standard Time'],
  ['South Sudan Standard Time', 'Africa/Juba', 'South Sudan Standard Time'],
  ['Libya Standard Time', 'Africa/Tripoli', 'Libya Standard Time'],
  ['E. Africa Standard Time', 'Africa/Nairobi', 'E. Africa Standard Time'],
  ['Belarus Standard Time', 'Europe/Minsk', 'Belarus Standard Time'],
  ['Arab Standard Time', 'Asia/Riyadh', '阿拉伯标准时间（利雅得）'],
  ['W. Mongolia Standard Time', 'Asia/Hovd', 'W. Mongolia Standard Time'],
  ['Aus Central W. Standard Time', 'Australia/Eucla', 'Aus Central W. Standard Time'],
  ['Cen. Australia Standard Time', 'Australia/Adelaide', 'Cen. Australia Standard Time'],
  ['Bougainville Standard Time', 'Pacific/Bougainville', 'Bougainville Standard Time'],
]

export function listTimezones() {
  return ZONES.map(([id, ianaId, zh]) => ({
    id,
    ianaId,
    displayName: zh,
    baseUtcOffset: offsetOf(ianaId),
    supportsDaylightSavingTime: usesDst(ianaId),
    isSystem: id === systemZone()
  }))
}

export function systemZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

export function offsetOf(tz) {
  try {
    const now = new Date()
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    const p = {}
    for (const part of fmt.formatToParts(now)) p[part.type] = part.value
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
    const diff = Math.round((asUtc - now.getTime()) / 60000)
    const sign = diff < 0 ? '-' : '+'
    const a = Math.abs(diff)
    return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`
  } catch { return '+00:00' }
}

export function usesDst(tz) {
  try {
    const year = new Date().getUTCFullYear()
    return offsetOfAt(tz, new Date(Date.UTC(year, 0, 1))) !== offsetOfAt(tz, new Date(Date.UTC(year, 6, 1)))
  } catch { return false }
}

function offsetOfAt(tz, date) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const p = {}
  for (const part of fmt.formatToParts(date)) p[part.type] = part.value
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return (asUtc - date.getTime()) / 60000
}

export function isValidZone(id) {
  if (!id) return false
  if (ZONES.some(z => z[0].toLowerCase() === String(id).toLowerCase())) return true
  try { new Intl.DateTimeFormat('en-CA', { timeZone: id }); return true } catch { return false }
}

// Windows ID → IANA（供引擎内部换算展示用）
export function toIana(id) {
  const hit = ZONES.find(z => z[0].toLowerCase() === String(id).toLowerCase())
  return hit ? hit[1] : (id || 'UTC')
}
