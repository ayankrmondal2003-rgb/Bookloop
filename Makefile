# AWS SAM supplies a clean ARTIFACTS_DIR. Explicit inputs exclude local data and test files.
.PHONY: build-BookLoop
build-BookLoop:
	test -n "$(ARTIFACTS_DIR)"
	mkdir -p "$(ARTIFACTS_DIR)/web/art" "$(ARTIFACTS_DIR)/web/fonts"
	cp server/app.py server/storage.py "$(ARTIFACTS_DIR)/"
	cp web/index.html web/styles.css web/icons.js web/photos.js web/store.js web/app.js web/sell.js web/codes.js web/features.js web/extras.js web/prefs.js web/home.js web/sw.js web/manifest.webmanifest web/NOTICE.txt "$(ARTIFACTS_DIR)/web/"
	if test -f web/catalog.json; then cp web/catalog.json "$(ARTIFACTS_DIR)/web/"; fi
	if test -f .local/demo-anchor.txt; then cp .local/demo-anchor.txt "$(ARTIFACTS_DIR)/"; fi
	cp web/art/icon-192.png web/art/icon-512.png web/art/mark.svg web/art/hero.svg web/art/library.webp "$(ARTIFACTS_DIR)/web/art/"
	cp web/fonts/DMSans_400Regular.ttf web/fonts/DMSans_700Bold.ttf web/fonts/Fraunces_700Bold.ttf \
		web/fonts/DM-Sans-OFL.txt web/fonts/Fraunces-OFL.txt "$(ARTIFACTS_DIR)/web/fonts/"
	python3 -m pip install --disable-pip-version-check --no-compile --only-binary=:all: \
		--platform manylinux_2_28_x86_64 --implementation cp --python-version 3.12 --abi cp312 \
		-r server/requirements.txt --target "$(ARTIFACTS_DIR)"
