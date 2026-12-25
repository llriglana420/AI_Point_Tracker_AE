/* Minimal CEP bridge. No network or external runtime dependencies. */
(function (global) {
  "use strict";

  function CSInterface() {
    this.hostEnvironment = null;
    if (global.__adobe_cep__) {
      try {
        this.hostEnvironment = JSON.parse(global.__adobe_cep__.getHostEnvironment());
      } catch (error) {
        this.hostEnvironment = null;
      }
    }
  }

  CSInterface.prototype.evalScript = function (script, callback) {
    if (!global.__adobe_cep__) {
      if (callback) callback("EvalScript error: CEP is unavailable");
      return;
    }
    global.__adobe_cep__.evalScript(script, callback || function () {});
  };

  CSInterface.prototype.closeExtension = function () {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.closeExtension === "function") {
      global.__adobe_cep__.closeExtension();
    }
  };

  CSInterface.prototype.requestOpenExtension = function (extensionId, params) {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.requestOpenExtension === "function") {
      global.__adobe_cep__.requestOpenExtension(extensionId, params || "");
    }
  };

  CSInterface.prototype.getSystemPath = function (pathType) {
    if (!global.__adobe_cep__) return "";
    return global.__adobe_cep__.getSystemPath(pathType);
  };

  CSInterface.SystemPath = {
    USER_DATA: "userData",
    COMMON_FILES: "commonFiles",
    MY_DOCUMENTS: "myDocuments",
    APPLICATION: "application",
    EXTENSION: "extension"
  };

  global.CSInterface = CSInterface;
}(window));
