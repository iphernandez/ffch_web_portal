from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
from pptx.dml.color import RGBColor

# =========================
# CONFIGURACION
# =========================

prs = Presentation()

prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

COLORS = {
    "navy": RGBColor(11, 31, 58),
    "blue": RGBColor(23, 105, 199),
    "silver": RGBColor(217, 217, 217),
    "gold": RGBColor(212, 175, 55),
    "white": RGBColor(255, 255, 255),
    "dark": RGBColor(30, 30, 30)
}


# =========================
# HELPERS
# =========================

def add_background(slide, color):
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = color

def add_title(slide, title):

    box = slide.shapes.add_textbox(
        Inches(0.5),
        Inches(0.25),
        Inches(11),
        Inches(0.8)
    )

    p = box.text_frame.paragraphs[0]
    p.text = title
    p.font.size = Pt(28)
    p.font.bold = True
    p.font.color.rgb = COLORS["white"]

def add_footer(slide):

    line = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.RECTANGLE,
        0,
        Inches(7.2),
        Inches(13.33),
        Inches(0.3)
    )

    line.fill.solid()
    line.fill.fore_color.rgb = COLORS["gold"]
    line.line.color.rgb = COLORS["gold"]

def add_placeholder_box(slide, title, x, y, w, h):

    rect = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(x),
        Inches(y),
        Inches(w),
        Inches(h)
    )

    rect.fill.solid()
    rect.fill.fore_color.rgb = COLORS["silver"]

    rect.text = title


# =========================
# PORTADA
# =========================

slide = prs.slides.add_slide(prs.slide_layouts[6])

add_background(slide, COLORS["navy"])

title = slide.shapes.add_textbox(
    Inches(1),
    Inches(1.4),
    Inches(11),
    Inches(1)
)

title.text = "IX GRAN GALA F.F.C.H."

subtitle = slide.shapes.add_textbox(
    Inches(1),
    Inches(2.3),
    Inches(11),
    Inches(0.5)
)

subtitle.text = "Temporada 2026"

add_placeholder_box(
    slide,
    "INSERTAR ESCUDO F.F.C.H.",
    4.6,
    3.0,
    4,
    2
)

add_footer(slide)


# =========================
# SECCIONES
# =========================

sections = [
    "Agradecimientos",
    "Eventos",
    "Auspiciantes",
    "Premios a lo Mejor del Futbol"
]

for section in sections:

    slide = prs.slides.add_slide(prs.slide_layouts[6])

    add_background(slide, COLORS["blue"])
    add_title(slide, section)

    add_placeholder_box(
        slide,
        "Contenido editable",
        1,
        2,
        11,
        3
    )

    add_footer(slide)


# =========================
# PREMIOS
# =========================

awards = [

    (
        "🤝 Empatia y Solidaridad",
        [
            "Luis se cayó solo por apoyar a PatoH"
        ],
        "Luis"
    ),

    (
        "🐂 El Fandi y Manolete",
        [
            "Rafa acompañó la pelota",
            "Rafa repitió la jugada"
        ],
        ""
    ),

    (
        "🏎️ Fitipaldi",
        [
            "David Gallegos se embarrancó"
        ],
        "David Gallegos"
    ),

    (
        "😈 Mejor Bullying",
        [
            "José - Corre por la bola",
            "Javi - Doesn't look like it"
        ],
        ""
    ),

    (
        "🤿 Greg Louganis",
        [
            "Michael"
        ],
        "Michael"
    ),

    (
        "🎨 Mejor Jugada Innovadora",
        [
            "Gol accidental de Rafa",
            "Chilena tortuga de Javi"
        ],
        ""
    ),

    (
        "⚽ Premio Puskas",
        [
            "Jugador Anónimo"
        ],
        "Jugador Anónimo"
    ),

    (
        "🎯 Premio Dunne",
        [
            "Javi",
            "Enrique"
        ],
        ""
    ),

    (
        "🦍 Macho Alfa",
        [
            "Sin nominados"
        ],
        "Sin ganador"
    ),

    (
        "🐜 Mejor Falta Hormiga",
        [
            "Javi",
            "Rafa",
            "Luis"
        ],
        ""
    ),

    (
        "😭 Pipita Higuain",
        [
            "Rafa",
            "Javi",
            "Poncho",
            "Juan",
            "Andrew",
            "Jose",
            "David",
            "Ahmed Jr",
            "Nico",
            "Rafaaland"
        ],
        ""
    ),

    (
        "👔 Gran Varon",
        [
            "Top jugadores del año"
        ],
        ""
    )

]

for award_name, nominees, winner in awards:

    slide = prs.slides.add_slide(prs.slide_layouts[6])

    add_background(slide, COLORS["navy"])
    add_title(slide, award_name)

    # NOMINADOS

    nominees_box = slide.shapes.add_textbox(
        Inches(0.5),
        Inches(1.3),
        Inches(6.5),
        Inches(5)
    )

    nominees_text = "NOMINADOS\n\n"

    for n in nominees:
        nominees_text += f"• {n}\n"

    nominees_box.text = nominees_text

    # GANADOR

    winner_box = slide.shapes.add_shape(
        MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE,
        Inches(7.5),
        Inches(1.3),
        Inches(5),
        Inches(1.5)
    )

    winner_box.fill.solid()
    winner_box.fill.fore_color.rgb = COLORS["gold"]

    if winner:
        winner_box.text = f"🏆 GANADOR\n{winner}"
    else:
        winner_box.text = "🏆 GANADOR\n________________"

    # FOTO

    add_placeholder_box(
        slide,
        "INSERTAR FOTO DEL GANADOR",
        7.5,
        3.1,
        2.4,
        2.0
    )

    # VIDEO

    add_placeholder_box(
        slide,
        "INSERTAR VIDEO",
        10.1,
        3.1,
        2.4,
        2.0
    )

    add_footer(slide)


# =========================
# VIDEO DE LA GALA
# =========================

slide = prs.slides.add_slide(prs.slide_layouts[6])

add_background(slide, COLORS["blue"])
add_title(slide, "🎥 Video de la Gala")

add_placeholder_box(
    slide,
    "PEGAR LINK YOUTUBE",
    2,
    2,
    9,
    2
)

add_footer(slide)


# =========================
# SALON DE LA FAMA
# =========================

slide = prs.slides.add_slide(prs.slide_layouts[6])

add_background(slide, COLORS["dark"])
add_title(slide, "🏆 Salon de la Fama")

add_placeholder_box(
    slide,
    "FOTO DEL HOMENAJEADO",
    0.8,
    1.5,
    4.5,
    4.5
)

add_placeholder_box(
    slide,
    "MERITOS Y BIOGRAFIA",
    5.7,
    1.5,
    6.5,
    4.5
)

add_footer(slide)


# =========================
# CIERRE
# =========================

slide = prs.slides.add_slide(prs.slide_layouts[6])

add_background(slide, COLORS["navy"])

box = slide.shapes.add_textbox(
    Inches(1),
    Inches(2),
    Inches(11),
    Inches(2)
)

box.text = (
    "Gracias por otra gran temporada.\n\n"
    "Nos vemos en la X Gran Gala F.F.C.H."
)

add_footer(slide)

# =========================
# GUARDAR
# =========================

prs.save("FFCH_IX_Gala_Profesional.pptx")

print("Presentación creada correctamente.")