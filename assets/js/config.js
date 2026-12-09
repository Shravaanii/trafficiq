// TrafficIQ settings.
//
// TOMTOM_KEY: paste your free TomTom key between the quotes to turn on live traffic for
// everyone who opens the site. Get one at https://developer.tomtom.com (no card needed).
// In the TomTom dashboard, limit the key to your site's address so nobody else can use it.
// Leave it empty and the site runs in demo mode; visitors can still add their own key
// from the "Live traffic" button.
export const CONFIG = {
  TOMTOM_KEY: 'dG1g0EAXS8jPwMQqKKuvY9845FEtW59Q',

  // How long to reuse traffic answers before asking TomTom again (saves the free quota).
  CACHE_MINUTES: 3,

  // Refresh the live map this often while the page is open and visible.
  AUTO_REFRESH_MINUTES: 5,

  DEFAULT_CITY: 'mumbai',
};
