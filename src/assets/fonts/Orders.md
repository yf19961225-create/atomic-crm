# Order PDF fonts

Orders.ttf and OrdersExtended.ttf are static weight 500 instances of the adjacent NotoSansSC-Variable.ttf under the same SIL Open Font License (OFL.txt). The compact version includes the simplified Chinese coverage of @fontsource/noto-sans-sc, Latin, Greek, Cyrillic, punctuation and the seller name character 洣. Load the extended version only when needed.

To regenerate from the project root with fontTools 4.69.1, use the following Python. Keep four-byte glyph padding for pdf-lib/fontkit's short TrueType offsets. Use uncompressed TTF to avoid re-inflating the glyph table on every character lookup.

```python
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = TTFont("src/assets/fonts/NotoSansSC-Variable.ttf")
base = TTFont("node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-500-normal.woff")
instantiateVariableFont(font, {"wght": 500}, inplace=True)
font["glyf"].padding = 4
font.save("src/assets/fonts/OrdersExtended.ttf")
small = subset.Subsetter()
small.populate(unicodes=set(base.getBestCmap()) | {ord("洣")} | set(range(32, 0x530)) | set(range(0x2000, 0x2100)))
small.subset(font)
font["glyf"].padding = 4
font.save("src/assets/fonts/Orders.ttf")
```
