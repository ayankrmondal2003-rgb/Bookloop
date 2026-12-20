# BookLoop credits

BookLoop was built for AWS Winter Hacks with coding assistance from OpenAI Codex and Claude Code. The browser interface, line icons, SVG mark and winter illustration are original project work. The app uses local image checks for brightness and sharpness. It does not generate book photos or grade condition with AI.

## Included fonts

| Files | Attribution | License |
| --- | --- | --- |
| DM Sans Regular and Bold | © 2014 [The DM Sans Project Authors](https://github.com/googlefonts/dm-fonts) | [SIL Open Font License 1.1](web/fonts/DM-Sans-OFL.txt) |
| Fraunces Bold | © 2018 [The Fraunces Project Authors](https://github.com/undercasetype/Fraunces) | [SIL Open Font License 1.1](web/fonts/Fraunces-OFL.txt) |

## Software and services

- [ZXing for JS](https://github.com/zxing-js/library) decodes ISBN barcodes and QR images. [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) renders handover codes. [esbuild](https://esbuild.github.io/) bundles the scanner locally. See [third-party notices](web/NOTICE.txt).
- [Open Library](https://openlibrary.org/) and [Crossref](https://www.crossref.org/) supply optional bibliographic suggestions by ISBN.

The optional engineering shelf links to the [Open Textbook Library](https://open.umn.edu/opentextbooks/subjects/engineering) for textbook records and externally hosted covers. Each demo detail page identifies the source and credits. Sample rupee prices are invented for practice.

- [Pillow](https://github.com/python-pillow/Pillow) handles JPEG decoding and re-encoding under the HPND license. See the [version pin](server/requirements.txt).
- [Boto3](https://github.com/boto/boto3) provides the AWS SDK in Lambda. [AWS SAM CLI](https://github.com/aws/aws-sam-cli) builds the package. Both use Apache License 2.0.
- The Python standard library provides the local HTTP server and SQLite interface. The hosted version uses Amazon API Gateway, AWS Lambda, Amazon Cognito, Amazon DynamoDB, Amazon S3 and Amazon CloudWatch Logs.
- Development tools include [Moto](https://github.com/getmoto/moto) and [Playwright](https://github.com/microsoft/playwright-python) for simulated AWS and browser testing, both under Apache License 2.0.

These third-party licenses apply to their respective components. This repository specifies no separate license for the original project code.
