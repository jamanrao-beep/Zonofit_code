/**
 * @expo/vector-icons calls Font.loadAsync when an icon mounts and does not
 * catch a failed download. One missing font then rejects once per icon.
 * Wait for our preload, then swallow a download failure so the screen stays up.
 */
function guardIconSet(Icon) {
  if (!Icon || typeof Icon !== "function" || !Icon.prototype) return Icon;

  const mount = Icon.prototype.componentDidMount;
  if (typeof mount === "function") {
    Icon.prototype.componentDidMount = function componentDidMount() {
      const instance = this;
      const args = arguments;
      const finish = () => {
        try {
          const result = mount.apply(instance, args);
          if (result && typeof result.then === "function") {
            return result.catch(() => {});
          }
          return result;
        } catch {
          return undefined;
        }
      };
      const pending = global.__zonofitIconFonts;
      if (pending && typeof pending.then === "function") {
        return Promise.resolve(pending).then(finish, finish);
      }
      return finish();
    };
  }

  if (typeof Icon.loadFont === "function") {
    const loadFont = Icon.loadFont;
    Icon.loadFont = function loadFontGuarded() {
      const args = arguments;
      return Promise.resolve()
        .then(() => loadFont.apply(Icon, args))
        .catch(() => undefined);
    };
  }

  if (typeof Icon.getImageSource === "function") {
    const getImageSource = Icon.getImageSource;
    Icon.getImageSource = function getImageSourceGuarded() {
      const args = arguments;
      return Promise.resolve()
        .then(() => getImageSource.apply(Icon, args))
        .catch(() => null);
    };
  }

  return Icon;
}

module.exports = { guardIconSet };
