# SPDX-License-Identifier: GPL-3.0-or-later
include $(TOPDIR)/rules.mk

PKG_NAME:=smartsafehub-app-developer-toolbox
PKG_VERSION:=1.1.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-3.0-or-later
PKG_LICENSE_FILES:=source/LICENSES/GPL-3.0-or-later.txt source/LICENSES/THIRD_PARTY_NOTICES.md
PKG_MAINTAINER:=SmartSafeHub Contributors
PKGARCH:=all

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=Developer Toolbox
  DEPENDS:=+uhttpd
endef

define Package/$(PKG_NAME)/description
  Local browser developer utilities for formatting, encoding and conversion.
endef

define Build/Prepare
	$(INSTALL_DIR) $(PKG_BUILD_DIR)/source
	$(CP) ./src ./scripts ./tests ./LICENSES ./.github ./.gitignore ./package.json ./package-lock.json ./Makefile ./README.md ./SECURITY-QA.md ./UI-QA.md ./CHANGELOG.md ./license-policy.json ./index.html ./legal.html ./icon.png $(PKG_BUILD_DIR)/source/
endef

define Build/Configure
endef

define Build/Compile
	cd $(PKG_BUILD_DIR)/source && node scripts/package.mjs
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)/www/developer-toolbox
	$(CP) $(PKG_BUILD_DIR)/source/dist/. $(1)/www/developer-toolbox/
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
