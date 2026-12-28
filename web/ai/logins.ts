const CONNECTION = 'The app could not connect to Microsoft, Xbox or Minecraft. Usually the internet, a firewall, an antivirus program, a VPN or a DNS filter is in the way. Try another network, or without the VPN.'

const LOGIN_ERRORS: Record<string, string> = {
  minecraft_auth_token_expired: 'The saved Microsoft login has run out or was taken back. The user has to sign this account out and in again.',
  minecraft_auth_clock_out_of_sync: 'Xbox refused the first step. Mostly the clock or the time zone of this computer is wrong: set both to automatic, start the app again, then sign in again.',
  minecraft_auth_rate_limited: 'Microsoft or Minecraft blocks signing in for a while, because there were too many tries. Wait about an hour, then try once.',
  minecraft_auth_service_unavailable: 'The login service of Minecraft has a fault right now. Wait some minutes and look at the status page of Xbox.',
  minecraft_auth_no_profile: 'This Microsoft account has no profile for Minecraft: Java Edition. Either it is not the account that owns the game, or the game was bought just now: start it once with the official launcher, then sign in again.',
  minecraft_auth_network: CONNECTION,
  minecraft_auth_connection_refused: CONNECTION,
  minecraft_auth_age_verification: 'This account has to prove its age first, a rule in the United Kingdom. The user does that on minecraft.net after signing in there.',
  minecraft_auth_no_xbox_profile: 'This account has no Xbox profile or does not own Minecraft. Sign in on minecraft.net once and finish the Xbox profile there.',
  minecraft_auth_region_unavailable: 'Xbox is not available in the country of this account, so it cannot sign in.',
  minecraft_auth_adult_verification: 'This account has to prove that it belongs to an adult, a rule in South Korea. The user does that on xbox.com.',
  minecraft_auth_underage: 'This account belongs to a child and is in no Microsoft family. An adult has to add it to a family group first.',
  minecraft_auth_banned: 'Xbox has suspended this account. Only the user can look into that, on support.xbox.com.',
  minecraft_auth_restricted: 'This account may not play online. A guardian can allow it in the Microsoft family settings.',
  minecraft_auth_terms_not_accepted: 'This account has not accepted the terms of Xbox yet. Sign in on xbox.com and accept them, then try again.',
  minecraft_auth_xsts_rejected: 'Xbox refused this account without saying why. Sign in with the official Minecraft launcher once and follow what it says.',
  not_logged_in: 'No Minecraft account is signed in. manage_account do=sign_in opens the window for it.',
  login_canceled: 'Signing in was cancelled.',
  network_error: 'The app could not reach the servers for signing in. Check the internet, a firewall or a VPN.',
}

const OTHER_LOGIN_ERROR = 'Signing in to Minecraft failed for a reason the app does not know. Sign in on minecraft.net or with the official launcher once, it may say what is missing.'

export const whyNoLogin = (code: unknown): string | null => {
  if (typeof code !== 'string') return null
  return (Object.hasOwn(LOGIN_ERRORS, code) && LOGIN_ERRORS[code]) || (code.startsWith('minecraft_auth_') ? OTHER_LOGIN_ERROR : null)
}
