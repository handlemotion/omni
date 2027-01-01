# Changelog

## [0.15.0](https://github.com/handlemotion/wok/compare/ios-v0.14.0...ios-v0.15.0) (2026-12-31)


### Features

* **ios:** swipe between emails, collapse title on scroll, and use Liquid Glass actions ([#307](https://github.com/handlemotion/wok/issues/307)) ([65f92b5](https://github.com/handlemotion/wok/commit/65f92b5281c999383e712f4bdb7376240df80ae0))
* **worker:** add Free tier for connected accounts and lower Startup pricing ([#297](https://github.com/handlemotion/wok/issues/297)) ([53a54b3](https://github.com/handlemotion/wok/commit/53a54b30d58d801d636f91789693c267d96a4d94))


### Fixes

* **ios:** load conversations when iOS wrongly reports no network ([#286](https://github.com/handlemotion/wok/issues/286)) ([70cb165](https://github.com/handlemotion/wok/commit/70cb16527e816fe4cfbc595f894091b6e004a6cd))
* **ios:** stop threads and refresh from hanging on flaky cellular ([#294](https://github.com/handlemotion/wok/issues/294)) ([8c44d27](https://github.com/handlemotion/wok/commit/8c44d276a8629572842f78d7ff2c412f0831da5c))


### Performance

* **ios:** shrink bundle by 5.2MB, cut startup waterfall, and speed up scrolling ([#284](https://github.com/handlemotion/wok/issues/284)) ([1b3dbde](https://github.com/handlemotion/wok/commit/1b3dbde75cce5393044a334d396c8964003a3d8e))
* **mail:** make thread detail pages load near-instantly ([#295](https://github.com/handlemotion/wok/issues/295)) ([0db4e8c](https://github.com/handlemotion/wok/commit/0db4e8cde40c8f7601afec3f55fbafb29a14c2bb))

## [0.14.0](https://github.com/handlemotion/wok/compare/ios-v0.13.0...ios-v0.14.0) (2026-12-28)


### Features

* **ios:** rebuild the app around mail with one line of views ([#280](https://github.com/handlemotion/wok/issues/280)) ([4abc853](https://github.com/handlemotion/wok/commit/4abc853969b133dab4829df24a19b394e8b49faa))

## [0.13.0](https://github.com/handlemotion/wok/compare/ios-v0.12.0...ios-v0.13.0) (2026-12-28)


### Features

* **ios:** set up push notifications and deep-link payloads ([#269](https://github.com/handlemotion/wok/issues/269)) ([8859bfc](https://github.com/handlemotion/wok/commit/8859bfc9770bcd9104b77db89cfbc46e8dd2c401))


### Performance

* **worker:** deliver notifications faster on server, desktop, and iOS ([#266](https://github.com/handlemotion/wok/issues/266)) ([76a9e4a](https://github.com/handlemotion/wok/commit/76a9e4a961f4d810a812dd6bab7548d171d84568))

## [0.12.0](https://github.com/handlemotion/omni/compare/ios-v0.11.1...ios-v0.12.0) (2026-12-23)


### Features

* **web:** adopt blue 3-row brand icon across apps and polish thread spacing ([#237](https://github.com/handlemotion/omni/issues/237)) ([5caec75](https://github.com/handlemotion/omni/commit/5caec75aa0ebc2622f50c5d2474a9f9473dd8e5a))

## [0.11.1](https://github.com/handlemotion/omni/compare/ios-v0.11.0...ios-v0.11.1) (2026-12-05)


### Fixes

* **ios:** a conversation keeps its scroll position while it loads ([#190](https://github.com/handlemotion/omni/issues/190)) ([f7ba3e4](https://github.com/handlemotion/omni/commit/f7ba3e45800347c4a37c13f2d6954b420f8084ce))
* **ios:** Settings uses the round Back button the conversation bar uses ([#192](https://github.com/handlemotion/omni/issues/192)) ([539832e](https://github.com/handlemotion/omni/commit/539832ede512e914726e0a5f110a6026253fd388))

## [0.11.0](https://github.com/handlemotion/omni/compare/ios-v0.10.0...ios-v0.11.0) (2026-12-03)


### Features

* **web:** split Pages from Drive ([#151](https://github.com/handlemotion/omni/issues/151)) ([f7fa65a](https://github.com/handlemotion/omni/commit/f7fa65a2cfe6cf53d9866b7478826991bf3cdc90))

## [0.10.0](https://github.com/handlemotion/omni/compare/ios-v0.9.0...ios-v0.10.0) (2026-11-24)


### Features

* **ios:** compose as a full page with Back, inside the card above the rail ([#71](https://github.com/handlemotion/omni/issues/71)) ([69bdfb7](https://github.com/handlemotion/omni/commit/69bdfb75c0b5cf9e7eb36bf4fb28905a6213c446))
* **ios:** floating navigation bar: module, main pages, main action; the chevron slides the page up ([#74](https://github.com/handlemotion/omni/issues/74)) ([7ef90ab](https://github.com/handlemotion/omni/commit/7ef90ab089ba15f3cc2fe7e0bf9d2012ef6f4b52))
* **ios:** keep the module rail on every page, pushed pages included ([#68](https://github.com/handlemotion/omni/issues/68)) ([bcbd217](https://github.com/handlemotion/omni/commit/bcbd21743c2e2cfe57134eb988cfcc7642e082c0))
* **ios:** our own floating sheet, inset with concentric corners, closing on a pull anywhere ([#69](https://github.com/handlemotion/omni/issues/69)) ([2788fc9](https://github.com/handlemotion/omni/commit/2788fc967b40b4ae3ed376e26c30a2c4b5145da8))
* **ios:** pull the links down to close the rail, instant module switch, clean lockfile ([#76](https://github.com/handlemotion/omni/issues/76)) ([9eef346](https://github.com/handlemotion/omni/commit/9eef3461514c4fd14704fa9fd1c82f9181d4ec62))
* **ios:** small title alone on top; workspace in the module rail, search beside the main action ([#73](https://github.com/handlemotion/omni/issues/73)) ([10d8dbc](https://github.com/handlemotion/omni/commit/10d8dbc9cc89f60bc6a5e706a017fb7ec0a0d08c))
* **ios:** solid controls instead of Liquid Glass ([#72](https://github.com/handlemotion/omni/issues/72)) ([b301e99](https://github.com/handlemotion/omni/commit/b301e995e6a3aa4e5000c090d72141bc892bd838))
* rename the product from Omni to Wok in everything people read ([#92](https://github.com/handlemotion/omni/issues/92)) ([973284a](https://github.com/handlemotion/omni/commit/973284a380d2b08d3906b15028df5a640c4424c3))

## [0.9.0](https://github.com/handlemotion/omni/compare/ios-v0.8.0...ios-v0.9.0) (2026-11-23)


### Features

* **ios:** module section under the page card, swipeable module pages and a Meetings placeholder ([#66](https://github.com/handlemotion/omni/issues/66)) ([c3d67b3](https://github.com/handlemotion/omni/commit/c3d67b347a840f2765182af129b37e41ecd19391))

## [0.8.0](https://github.com/handlemotion/omni/compare/ios-v0.7.0...ios-v0.8.0) (2026-11-23)


### Features

* **ios:** dictate into the module search bar ([#906](https://github.com/handlemotion/omni/issues/906)) ([830d576](https://github.com/handlemotion/omni/commit/830d57649aac6294140b9cc057b91f3fc1401057))


### Fixes

* **ios:** replace an invalid App Store profile instead of failing the release ([#904](https://github.com/handlemotion/omni/issues/904)) ([2f9df1e](https://github.com/handlemotion/omni/commit/2f9df1e4dc57c4189886c0b944562dddcac04ed5))

## [0.7.0](https://github.com/wokshop/omni/compare/ios-v0.6.0...ios-v0.7.0) (2026-11-23)


### Features

* **ios:** Drive cards with content previews, spaces menu, and a fading top bar ([#901](https://github.com/wokshop/omni/issues/901)) ([7c54e20](https://github.com/wokshop/omni/commit/7c54e20fede63731db349168617574438e99f85a))
* **ios:** module search bar over the dock, top-right action group, and one iOS 26 edge blur ([#903](https://github.com/wokshop/omni/issues/903)) ([f53ca5f](https://github.com/wokshop/omni/commit/f53ca5f5da52937aaeff7140dc017c1e15cb6aa7))

## [0.6.0](https://github.com/wokshop/omni/compare/ios-v0.5.0...ios-v0.6.0) (2026-11-23)


### Features

* **auth:** replace magic link with email OTP, add Apple OAuth, and native iOS sign-in ([#899](https://github.com/wokshop/omni/issues/899)) ([7ecb860](https://github.com/wokshop/omni/commit/7ecb86050597a924319a67798055d28ac698d922))
* **ios:** bottom module dock, reveal drawer, calendar placeholder, and sign-in refresh ([#897](https://github.com/wokshop/omni/issues/897)) ([2cac6bf](https://github.com/wokshop/omni/commit/2cac6bf49677f99abca34191408a0c25c6ffffef))
* **ios:** Liquid Glass search tab, top-right action pill, drawer footer workspace switcher, and stroke spinner ([#900](https://github.com/wokshop/omni/issues/900)) ([82ea397](https://github.com/wokshop/omni/commit/82ea3971d584932072fef0a1416bd242d75b51d8))

## [0.5.0](https://github.com/wokshop/omni/compare/ios-v0.4.0...ios-v0.5.0) (2026-11-23)


### Features

* **ios:** add EAS Update for ~30s OTA updates ([#895](https://github.com/wokshop/omni/issues/895)) ([c6988d5](https://github.com/wokshop/omni/commit/c6988d58333dfab0aa8f5b3898ade02a3e1affdd))

## [0.4.0](https://github.com/wokshop/omni/compare/ios-v0.3.0...ios-v0.4.0) (2026-11-22)


### Features

* **ios:** a Personal space gets the CRM and Shared, and no Personal/Company label ([#876](https://github.com/wokshop/omni/issues/876)) ([153db21](https://github.com/wokshop/omni/commit/153db212b23b50403e5d2248196ed631f9cd0c9b))

## [0.3.0](https://github.com/wokshop/omni/compare/ios-v0.2.1...ios-v0.3.0) (2026-11-22)


### Features

* **drive:** cards preview their files; personal workspaces show their saved name ([#775](https://github.com/wokshop/omni/issues/775)) ([5d9f15d](https://github.com/wokshop/omni/commit/5d9f15ddfb649a032c0bdda53d490262ddba0365))
* **drive:** teamspaces: members, open or private, through the member door and the API ([#736](https://github.com/wokshop/omni/issues/736)) ([88b3bc3](https://github.com/wokshop/omni/commit/88b3bc37d8c9ae98cdf08d9e413205922751293d))

## [0.2.1](https://github.com/wokshop/omni/compare/ios-v0.2.0...ios-v0.2.1) (2026-11-21)


### Fixes

* **crm:** list leads and won deals on the Projects page, as the sidebar does ([#674](https://github.com/wokshop/omni/issues/674)) ([398ef01](https://github.com/wokshop/omni/commit/398ef01ce9e1dea6a3893e9a9db0dd43ad7bcdfc))
* **ios:** opening the menu no longer crashes the app ([#685](https://github.com/wokshop/omni/issues/685)) ([33c2979](https://github.com/wokshop/omni/commit/33c297969471b9e6dead7110d007bf22dab57e6a))

## [0.2.0](https://github.com/wokshop/omni/compare/ios-v0.1.1...ios-v0.2.0) (2026-11-20)


### Features

* **crm:** project files as a Drive folder, plus Drive files linked in place ([#580](https://github.com/wokshop/omni/issues/580)) ([d6813d5](https://github.com/wokshop/omni/commit/d6813d5d1f6fc9e19d7159b9e5b7301247ea608e))
* **crm:** record a contract signed elsewhere with its uploaded signed copy, who signed and when ([#612](https://github.com/wokshop/omni/issues/612)) ([bfda3f2](https://github.com/wokshop/omni/commit/bfda3f23598097675de07d37f2af4b59c4a92f75))
* **crm:** send contracts for signature from the deal, track each signer, keep the signed copy ([#597](https://github.com/wokshop/omni/issues/597)) ([34f989a](https://github.com/wokshop/omni/commit/34f989a2a880cd5aca6789c2fe99d1e3c412bf4c))
* **crm:** tasks, with a tasks page, a page per task and tasks on every record ([#581](https://github.com/wokshop/omni/issues/581)) ([a330edf](https://github.com/wokshop/omni/commit/a330edf49ac7496b223870696b7e4d87ddcd1020))
* **drive:** harden link sharing with expiry, passwords, view-only and a sharing policy ([#565](https://github.com/wokshop/omni/issues/565)) ([24bf1c4](https://github.com/wokshop/omni/commit/24bf1c4543604bee6304114f2b2c43c07202949e))
* **ios:** CRM tasks: a Tasks page, a screen per task, and tasks on each record ([#607](https://github.com/wokshop/omni/issues/607)) ([9de2b27](https://github.com/wokshop/omni/commit/9de2b27eab74ae92a97977145c7d66a2975c246c))
* **ios:** drive downloads resume, video streams, thumbnails and offline files ([#568](https://github.com/wokshop/omni/issues/568)) ([67a8519](https://github.com/wokshop/omni/commit/67a8519f14f72df0cd6883b694cdc0873b994afa))
* **ios:** drive uploads survive backgrounding and relaunch ([#562](https://github.com/wokshop/omni/issues/562)) ([089b48a](https://github.com/wokshop/omni/commit/089b48a4dccee2353c324b4dfec674ffb3d0848c))
* **ios:** open Drive share links in the app ([#604](https://github.com/wokshop/omni/issues/604)) ([f65b1af](https://github.com/wokshop/omni/commit/f65b1afabe5dedfb6c149317b326e306c109df16))
* **ios:** sentry crash and error reporting for ios and the mac file provider ([#586](https://github.com/wokshop/omni/issues/586)) ([d5c2c09](https://github.com/wokshop/omni/commit/d5c2c09a07acd74a9afccb035e242b168607d538))
* **ios:** show a project's plan and access on the deal screen ([#627](https://github.com/wokshop/omni/issues/627)) ([41e933d](https://github.com/wokshop/omni/commit/41e933da3989d2e7422ce5a2be7914a8966c7cbd))
* **ios:** sort, filter, archive and a deal board in the CRM, with owners, close dates and currency on records ([#588](https://github.com/wokshop/omni/issues/588)) ([acc8fb8](https://github.com/wokshop/omni/commit/acc8fb8f1547d83fc22936768139df3bc1be41bf))
* **web:** list active projects in the CRM sidebar instead of stage filters ([#605](https://github.com/wokshop/omni/issues/605)) ([01d520f](https://github.com/wokshop/omni/commit/01d520ff9e076fc1d02d9399f28f6137a025085c))
* **web:** list leads beside won projects in the CRM sidebar ([#631](https://github.com/wokshop/omni/issues/631)) ([aa95139](https://github.com/wokshop/omni/commit/aa95139549b365b02c61b63af099cae9d25be45a))


### Fixes

* **ios:** keep expo-file-system off the web build at startup ([#599](https://github.com/wokshop/omni/issues/599)) ([9b1a72e](https://github.com/wokshop/omni/commit/9b1a72e1b914a2e658bc9b2713ed573998610414))
* **web:** connect the timeline, pick close dates from a calendar, follow the path in the crumbs ([#634](https://github.com/wokshop/omni/issues/634)) ([76c6ded](https://github.com/wokshop/omni/commit/76c6ded9a770d755d753f8b4b2e8e802534784fa))

## [0.1.1](https://github.com/wokshop/omni/compare/ios-v0.1.0...ios-v0.1.1) (2026-11-19)


### Fixes

* **ios:** rows fill and leave like the card, shell draws with its page, account avatars fill ([#557](https://github.com/wokshop/omni/issues/557)) ([e5bf284](https://github.com/wokshop/omni/commit/e5bf2843d3fbfdf70f4b14ef60250e9a53f3ce9a))
