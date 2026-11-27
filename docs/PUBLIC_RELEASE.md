# Public source and private builds

`tsukuyomi-tv` starts from a reviewed snapshot of v1.15.1. Its Git history
begins with that export. The previous maintainer repository remains private.
The public source carries no production paintings, app icons, signing files,
TV endpoints, raw SDK logs, or widget archives.

See the [license scope](../LICENSE-SCOPE.md) for first-party code, Blue Hour,
font notices and upstream terms. Use the [desktop demo](INSTALL.md#offline-desktop-demo)
to evaluate the launcher, or the [private artwork importer](INSTALL.md#import-local-artwork)
to reproduce the production inputs.

## Development and release workflow

1. Clone the public `tsukuyomi-tv` repository as `origin`. Create feature
   branches from its `main`. Use only this source checkout for public pushes.
2. Transfer reviewed source changes as patches or files when needed. Keep
   historical branches, tags, remotes and Git metadata in the private checkout.
3. Use the existing private asset-bearing checkout or a verified snapshot for
   full analysis and desktop tests. Pass its path explicitly. The public
   deploy script can stage only the needed hashed artwork into a private
   unsigned directory. Keep signing, target settings and output private.
4. Run the public-source guard on the exact commit and the checks below.
   Review changed license notices, CI output and any intended attachments.
   Keep public CI limited to source checks and synthetic inputs.
5. Release through ordinary reviewed pushes. Use new tags for future public
   releases and keep local signed widgets and rollback artifacts private.

```sh
python -B tools/check-public-tree.py --public-source --ref HEAD
python -B -m unittest discover -s tests -p 'test_public_check.py'
python -B -m unittest tools.kagami.test_hardware tools.kagami.test_staging
npm --prefix tests run check:es5
```
