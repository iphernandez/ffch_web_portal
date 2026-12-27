import os

from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.dml.color import RGBColor

# =====================================================
# CONFIGURACION
# =====================================================

OUTPUT_FILE = "output/FFCH_IX_Gala_2026.pptx"

ESCUDO_PATH = "assets/Escudo_Oficial_SinFondo.png"
MARITO_PATH = "assets/Marito_MillonDeAmigos_Oficial_SinFondo.png"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

# =====================================================
# COLORES
# =====================================================

COLORS = {
    "navy": RGBColor(11, 31, 58),
    "blue": RGBColor(23, 105, 199),
    "dark_blue": RGBColor(18, 52, 86),
    "gold": RGBColor(212, 175, 55),
    "silver": RGBColor(230, 230, 230),
    "white": RGBColor(255, 255, 255),
    "dark": RGBColor(40, 40, 40)
}

# =====================================================
# HELPERS
# =====================================================

def set_background(slide, color):
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = color


def add_footer(slide):

    footer = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.RECTANGLE,
        0,
        Inches(7.15),
        Inches(13.33),
        Inches(0.35)
    )

    footer.fill.solid()
    footer.fill.fore_color.rgb = COLORS["gold"]
    footer.line.color.rgb = COLORS["gold"]

    tx = slide.shapes.add_textbox(
        Inches(0.2),
        Inches(7.13),
        Inches(9),
        Inches(0.25)
    )

    tx.text_frame.text = (
        "Federación de Fútbol del Coloso de Hillsboro"
    )


def add_logo(slide):

    if os.path.exists(ESCUDO_PATH):
        slide.shapes.add_picture(
            ESCUDO_PATH,
            Inches(11.8),
            Inches(0.1),
            width=Inches(1)
        )


def add_marito(slide):

    if os.path.exists(MARITO_PATH):
        slide.shapes.add_picture(
            MARITO_PATH,
            Inches(11.0),
            Inches(5.0),
            width=Inches(1.7)
        )


def add_title(slide, title):

    box = slide.shapes.add_textbox(
        Inches(0.4),
        Inches(0.2),
        Inches(10),
        Inches(0.8)
    )

    p = box.text_frame.paragraphs[0]

    p.text = title
    p.font.bold = True
    p.font.size = Pt(24)
    p.font.color.rgb = COLORS["white"]


def placeholder(
    slide,
    text,
    x,
    y,
    w,
    h
):

    shp = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(x),
        Inches(y),
        Inches(w),
        Inches(h)
    )

    shp.fill.solid()
    shp.fill.fore_color.rgb = COLORS["silver"]

    shp.text = text


# =====================================================
# PORTADA
# =====================================================

slide = prs.slides.add_slide(prs.slide_layouts[6])

set_background(slide, COLORS["navy"])

title = slide.shapes.add_textbox(
    Inches(1),
    Inches(0.8),
    Inches(11),
    Inches(1)
)

title.text_frame.text = (
    "IX GRAN GALA F.F.C.H."
)

title.text_frame.paragraphs[0].font.size = Pt(32)

subtitle = slide.shapes.add_textbox(
    Inches(1),
    Inches(1.6),
    Inches(11),
    Inches(0.5)
)

subtitle.text_frame.text = (
    "Temporada 2026"
)

subtitle.text_frame.paragraphs[0].font.size = Pt(18)

if os.path.exists(ESCUDO_PATH):

    slide.shapes.add_picture(
        ESCUDO_PATH,
        Inches(4.8),
        Inches(2.2),
        width=Inches(3.2)
    )

else:

    placeholder(
        slide,
        "ESCUDO F.F.C.H.",
        4.8,
        2.5,
        3,
        2
    )

if os.path.exists(MARITO_PATH):

    slide.shapes.add_picture(
        MARITO_PATH,
        Inches(0.4),
        Inches(4.2),
        width=Inches(2)
    )

add_footer(slide)

# =====================================================
# SECCIONES
# =====================================================

sections = [
    "Agradecimientos",
    "Eventos",
    "Auspiciantes",
    "🏆 Premios a lo Mejor del Fútbol"
]

for sec in sections:

    slide = prs.slides.add_slide(
        prs.slide_layouts[6]
    )

    set_background(
        slide,
        COLORS["blue"]
    )

    add_logo(slide)
    add_title(slide, sec)

    placeholder(
        slide,
        "CONTENIDO EDITABLE",
        1,
        2,
        10,
        2
    )

    add_footer(slide)

# =====================================================
# PREMIOS
# =====================================================

awards = [

 ("🤝 Empatía y Solidaridad",
  ["Luis se cayó solo por apoyar a PatoH"],
  "Luis"),

 ("🐂 El Fandi y Manolete",
  [
      "Rafa acompañó la pelota al arco",
      "Rafa repitió la jugada"
  ],
  ""),

 ("🏎️ Fitipaldi",
  ["David Gallegos embarrancado"],
  "David Gallegos"),

 ("😈 Mejor Bullying",
  [
      "José: Corre por la bola",
      "Javi: Doesn't look like it"
  ],
  ""),

 ("🤿 Greg Louganis",
  ["Michael"],
  "Michael"),

 ("🎨 Mejor Jugada Innovadora",
  [
      "Gol accidental de Rafa",
      "Chilena tortuga de Javi"
  ],
  ""),

 ("⚽ Premio Puskás",
  [
      "Jugador Anónimo"
  ],
  "Jugador Anónimo"),

 ("🎯 Premio Dunne",
  [
      "Javi",
      "Enrique"
  ],
  ""),

 ("🦍 Macho Alfa",
  [
      "Sin nominados"
  ],
  "Sin ganador"),

 ("🐜 Mejor Falta Hormiga",
  [
      "Javi",
      "Rafa",
      "Luis"
  ],
  ""),

 ("😭 Pipita Higuaín",
  [
      "Rafa",
      "Javi",
      "Poncho",
      "Juan",
      "Andrew",
      "José",
      "David",
      "Ahmed Jr",
      "Nico",
      "Rafaaland"
  ],
  ""),

 ("👔 Gran Varón",
  [
      "Top jugadores del año"
  ],
  "")
]

for title, nominees, winner in awards:

    slide = prs.slides.add_slide(
        prs.slide_layouts[6]
    )

    set_background(
        slide,
        COLORS["dark_blue"]
    )

    add_logo(slide)
    add_marito(slide)
    add_title(slide, title)

    nominees_box = slide.shapes.add_textbox(
        Inches(0.5),
        Inches(1.1),
        Inches(6.5),
        Inches(4.8)
    )

    txt = "NOMINADOS\n\n"

    for n in nominees:
        txt += f"• {n}\n"

    nominees_box.text_frame.text = txt

    winner_box = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(7.4),
        Inches(1.1),
        Inches(5),
        Inches(1.4)
    )

    winner_box.fill.solid()
    winner_box.fill.fore_color.rgb = COLORS["gold"]

    if winner:
        winner_box.text = (
            f"🏆 GANADOR\n{winner}"
        )
    else:
        winner_box.text = (
            "🏆 GANADOR\n\n"
            "________________"
        )

    placeholder(
        slide,
        "📷 FOTO GANADOR",
        7.4,
        3.0,
        2.4,
        2.2
    )

    placeholder(
        slide,
        "🎥 VIDEO",
        10.0,
        3.0,
        2.4,
        2.2
    )

    add_footer(slide)

# =====================================================
# VIDEO DE LA GALA
# =====================================================

slide = prs.slides.add_slide(
    prs.slide_layouts[6]
)

set_background(
    slide,
    COLORS["blue"]
)

add_logo(slide)
add_title(slide, "🎥 Video de la Gala")

placeholder(
    slide,
    "PEGAR LINK YOUTUBE",
    2,
    2,
    8,
    2
)

add_footer(slide)

# =====================================================
# SALON DE LA FAMA
# =====================================================

slide = prs.slides.add_slide(
    prs.slide_layouts[6]
)

set_background(
    slide,
    COLORS["dark"]
)

add_logo(slide)

add_title(
    slide,
    "🏆 Salón de la Fama"
)

placeholder(
    slide,
    "FOTO",
    0.8,
    1.3,
    4.5,
    4.5
)

placeholder(
    slide,
    "MÉRITOS",
    5.8,
    1.3,
    6,
    4.5
)

add_footer(slide)

# =====================================================
# CIERRE
# =====================================================

slide = prs.slides.add_slide(
    prs.slide_layouts[6]
)

set_background(
    slide,
    COLORS["navy"]
)

add_logo(slide)

box = slide.shapes.add_textbox(
    Inches(1),
    Inches(2),
    Inches(11),
    Inches(2)
)

box.text_frame.text = (
    "Gracias por otra gran temporada\n\n"
    "Nos vemos en la X Gran Gala F.F.C.H.\n\n"
    "⚽🍻⚽🍻⚽"
)

add_footer(slide)

# =====================================================
# GUARDAR
# =====================================================

os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
prs.save(OUTPUT_FILE)

print()
print("=" * 60)
print("PRESENTACION GENERADA")
print(OUTPUT_FILE)
print("=" * 60)