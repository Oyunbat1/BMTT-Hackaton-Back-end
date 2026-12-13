# App guide (source of public/heybro-guide.pdf)

The mobile app opens `<API_URL>/heybro-guide.pdf` from "Аппын заавар" (home) and Settings.

Rebuild after editing `guide.html`:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer \
  --allow-file-access-from-files --print-to-pdf=../../public/heybro-guide.pdf "file://$PWD/guide.html"
```

Screenshots are from the iOS simulator (demo student). NotoSans is OFL, copied from mobile/assets/fonts.
