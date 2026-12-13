#!/usr/bin/env python3
"""BEE Library units sheet, version 2: the Hive Academy's own roadmap units (Dec 2026 roadmaps),
   with US codes (Common Core, NGSS) mapped underneath where they fit.
   CCSS text: standards.js from https://github.com/achievethecore/atc-coherence-map (git clone --depth 1).
   Usage: python3 build/standards/build_school_units.py <atc standards.js> <curriculum.json> <out.xlsx>"""
import json, re, sys, html
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation

atc_js, cur_path, out = sys.argv[1:4]
s = open(atc_js, encoding="utf-8").read()
atc = json.loads(s[s.index("{"):].rstrip().rstrip(";"))
cur = json.load(open(cur_path, encoding="utf-8"))

SUP = str.maketrans("0123456789-–+n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁻⁺ⁿ")
def sup(m):
    x = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip()
    return x.translate(SUP) if re.fullmatch(r"[0-9n+\-–]+", x) else "^(" + x + ")"
def clean(t, n=150):
    t = re.sub(r"</i>\s*<i>", "", t)
    t = re.sub(r"<sup>(.*?)</sup>", sup, t, flags=re.S)
    t = re.sub(r"<i><sup>(.*?)</sup></i>", sup, t, flags=re.S)
    t = html.unescape(re.sub(r"<[^>]+>", "", t))
    t = " ".join(t.replace("^(★)", "").replace("★", "").split())
    t = re.split(r"\s(?:For example|For instance|e\.g\.)[,:]?\s", t)[0].strip().rstrip(",;:")
    return t if len(t) <= n else t[:n - 1].rsplit(" ", 1)[0].rstrip(".,;:") + "…"

MATH = {x["id"]: clean(x["description"]) for x in atc["math"]}
ELA = {x["id"]: clean(x["description"]) for x in atc["ela"]}

DOM = {"RP": "Ratios and Proportional Relationships", "NS": "The Number System", "EE": "Expressions and Equations",
       "G": "Geometry", "SP": "Statistics and Probability", "F": "Functions",
       "N-RN": "The Real Number System", "N-Q": "Quantities", "N-CN": "The Complex Number System",
       "A-SSE": "Seeing Structure in Expressions", "A-APR": "Arithmetic with Polynomials and Rational Expressions",
       "A-CED": "Creating Equations", "A-REI": "Reasoning with Equations and Inequalities",
       "F-IF": "Interpreting Functions", "F-BF": "Building Functions", "F-LE": "Linear, Quadratic, and Exponential Models",
       "F-TF": "Trigonometric Functions", "G-CO": "Congruence", "G-SRT": "Similarity, Right Triangles, and Trigonometry",
       "G-C": "Circles", "G-GPE": "Expressing Geometric Properties with Equations",
       "G-GMD": "Geometric Measurement and Dimension", "G-MG": "Modeling with Geometry",
       "S-ID": "Interpreting Categorical and Quantitative Data", "S-IC": "Making Inferences and Justifying Conclusions",
       "S-CP": "Conditional Probability and the Rules of Probability", "S-MD": "Using Probability to Make Decisions"}

def is_std(code):  # leave out cluster headings like 6.RP.A or N-RN.A
    return bool(re.search(r"\.\d+[a-z]?$", code))

def grade_math(g):
    units = []
    for d in ["RP", "NS", "EE", "F", "G", "SP"]:
        codes = [c for c in MATH if c.startswith(f"{g}.{d}.") and is_std(c)]
        if codes: units.append((DOM[d], [(c, MATH[c]) for c in codes]))
    return units

def hs_math(doms):
    return [(f"{DOM[d]} ({d})", [(c, MATH[c]) for c in MATH if c.startswith(d + ".") and is_std(c)]) for d in doms]

STRAND = {"RL": "Reading: Literature", "RI": "Reading: Informational Text", "W": "Writing",
          "SL": "Speaking and Listening", "L": "Language"}
def ela(band, strands=("RL", "RI", "W", "SL", "L")):
    out = []
    for st in strands:
        codes = [c for c in ELA if re.fullmatch(rf"{re.escape(band)}\.{st}\.\d+", c)]
        codes.sort(key=lambda c: int(c.rsplit(".", 1)[1]))
        out.append((STRAND[st], [(c, ELA[c]) for c in codes]))
    return out

# NGSS: codes are official; the labels are BEE's own short wording
NG = {
 "MS-PS1-1": "Models of atoms making up molecules and extended structures", "MS-PS1-2": "Properties before and after substances interact: did a reaction happen?",
 "MS-PS1-3": "Synthetic materials come from natural resources and affect society", "MS-PS1-4": "Particle motion, temperature and state when thermal energy changes",
 "MS-PS1-5": "Atoms are conserved, so mass is conserved, in a reaction", "MS-PS1-6": "Design a device that releases or absorbs heat by a chemical process",
 "MS-PS2-1": "Newton's third law in a collision", "MS-PS2-2": "Change in motion depends on net force and mass",
 "MS-PS2-3": "What affects the strength of electric and magnetic forces", "MS-PS2-4": "Gravity is attractive and depends on mass",
 "MS-PS2-5": "Fields between objects that act without touching", "MS-PS3-1": "Kinetic energy, mass and speed",
 "MS-PS3-2": "Potential energy and distance between interacting objects", "MS-PS3-3": "Design a device that limits or increases heat transfer",
 "MS-PS3-4": "Energy transferred, mass and temperature change", "MS-PS3-5": "Kinetic energy changes when energy is transferred",
 "MS-PS4-1": "Wave amplitude and energy", "MS-PS4-2": "Waves reflected, absorbed or transmitted by materials",
 "MS-PS4-3": "Digital signals are more reliable than analog",
 "MS-LS1-1": "Living things are made of cells", "MS-LS1-2": "Parts of a cell and what they do", "MS-LS1-3": "Body systems made of interacting cells",
 "MS-LS1-4": "Behaviours and plant structures that help reproduction", "MS-LS1-5": "Environment and genes affect growth",
 "MS-LS1-6": "Photosynthesis: matter and energy", "MS-LS1-7": "Food broken down and rebuilt: respiration",
 "MS-LS1-8": "Senses send messages to the brain", "MS-LS2-1": "Resources limit organisms and populations",
 "MS-LS2-2": "Patterns of interaction between organisms", "MS-LS2-3": "Matter cycles and energy flows in ecosystems",
 "MS-LS2-4": "Changes to an ecosystem affect populations", "MS-LS2-5": "Solutions that protect biodiversity",
 "MS-LS3-1": "Mutations, proteins and traits", "MS-LS3-2": "Asexual and sexual reproduction and variation",
 "MS-LS4-1": "Patterns in the fossil record", "MS-LS4-2": "Anatomical similarities show relationships",
 "MS-LS4-3": "Similarities in embryo development", "MS-LS4-4": "Natural selection: variation and survival",
 "MS-LS4-5": "Technologies that change inherited traits", "MS-LS4-6": "Traits become more or less common over time",
 "MS-ESS1-1": "Earth, sun and moon: phases, eclipses, seasons", "MS-ESS1-2": "Gravity in the solar system and galaxies",
 "MS-ESS1-3": "Scale of objects in the solar system", "MS-ESS1-4": "Geologic time from rock layers",
 "MS-ESS2-1": "Rock cycle: Earth's materials and energy", "MS-ESS2-2": "Processes that change Earth's surface at different scales",
 "MS-ESS2-3": "Evidence of past plate motion", "MS-ESS2-4": "Water cycle driven by sunlight and gravity",
 "MS-ESS2-5": "Air masses and weather", "MS-ESS2-6": "Uneven heating, rotation and climate",
 "MS-ESS3-1": "Uneven spread of minerals, energy and groundwater", "MS-ESS3-2": "Forecasting and reducing natural hazards",
 "MS-ESS3-3": "Monitoring and reducing human impact", "MS-ESS3-4": "Population, consumption and Earth's systems",
 "MS-ESS3-5": "Causes of rising global temperatures",
 "MS-ETS1-1": "Define a design problem: criteria and constraints", "MS-ETS1-2": "Compare design solutions",
 "MS-ETS1-3": "Use test data to improve a design", "MS-ETS1-4": "Model and test a design step by step",
 "HS-LS1-1": "DNA structure decides protein structure", "HS-LS1-2": "Levels of organisation in multicellular organisms",
 "HS-LS1-3": "Feedback keeps homeostasis", "HS-LS1-4": "Mitosis and cell differentiation",
 "HS-LS1-5": "Photosynthesis turns light into chemical energy", "HS-LS1-6": "Sugars become amino acids and other large molecules",
 "HS-LS1-7": "Cellular respiration", "HS-LS2-1": "Carrying capacity", "HS-LS2-2": "Biodiversity and populations at different scales",
 "HS-LS2-3": "Aerobic and anaerobic cycling of matter and energy", "HS-LS2-4": "Energy through trophic levels",
 "HS-LS2-5": "Photosynthesis and respiration in the carbon cycle", "HS-LS2-6": "Ecosystem stability and change",
 "HS-LS2-7": "Reduce human impact on environment and biodiversity", "HS-LS2-8": "Group behaviour and survival",
 "HS-LS3-1": "DNA and chromosomes carry traits", "HS-LS3-2": "Sources of genetic variation", "HS-LS3-3": "Probability and trait variation",
 "HS-LS4-1": "Evidence for common ancestry", "HS-LS4-2": "Four factors of natural selection",
 "HS-LS4-3": "Helpful traits become more common", "HS-LS4-4": "Natural selection leads to adaptation",
 "HS-LS4-5": "Environmental change, speciation and extinction", "HS-LS4-6": "Reduce human impact on biodiversity (simulation)",
 "HS-PS1-1": "Periodic table and outer electrons", "HS-PS1-2": "Predict simple reactions from electrons and trends",
 "HS-PS1-3": "Bulk properties and forces between particles", "HS-PS1-4": "Energy change in reactions and bond energy",
 "HS-PS1-5": "Temperature, concentration and reaction rate", "HS-PS1-6": "Shift an equilibrium to get more product",
 "HS-PS1-7": "Mass is conserved in reactions", "HS-PS1-8": "Fission, fusion and radioactive decay",
 "HS-PS2-6": "Molecular structure of designed materials", "HS-PS3-1": "Model of energy change in a system",
 "HS-PS3-2": "Energy as motion of particles and in fields", "HS-PS3-4": "Heat flows toward equal temperature",
}
def ng(*codes): return [(c, NG[c]) for c in codes]
MS_ETS = ("Engineering Design", ng("MS-ETS1-1", "MS-ETS1-2", "MS-ETS1-3", "MS-ETS1-4"))
def ap(*names): return [(n, []) for n in names]

ANY = "(any unit)"   # course-level standards: offered for every unit that has no codes of its own

def M(*prefixes):
    out = []
    for p in prefixes:
        for c in MATH:
            if is_std(c) and (c == p or c.startswith(p + ".") or (c.startswith(p) and c[len(p):].isalpha() and len(c) - len(p) == 1)):
                if (c, MATH[c]) not in out: out.append((c, MATH[c]))
    return out

def ela_all(band, strands=("RL", "RI", "W", "SL", "L")):
    return [s for _, lst in ela(band, strands) for s in lst]

def U(n, name): return f"Unit {n}: {name}"
def plain(*names): return [(n, []) for n in names]

SCHOOL = "School roadmap"
SCHOOL_CC = "School roadmap + Common Core (mapping suggested)"
SCHOOL_NG = "School roadmap + NGSS codes (labels by BEE)"

# ---------- Maths ----------
def ms_math(g):
    names = {"RP": "Ratios & Proportions", "NS": "The Number System", "EE": "Expressions & Equations",
             "F": "Functions", "G": "Geometry", "SP": "Statistics & Probability"}
    order = {6: ["RP", "NS", "EE", "G", "SP"], 7: ["RP", "NS", "EE", "G", "SP"], 8: ["NS", "EE", "F", "G", "SP"]}[g]
    return [(names[d], [(c, MATH[c]) for c in MATH if c.startswith(f"{g}.{d}.") and is_std(c)]) for d in order]

ALG1 = [
 (U(1, "Linear Functions & Equations"), M("N-Q.A", "A-CED.A", "A-REI.A", "A-REI.B.3", "A-REI.C", "A-REI.D", "F-IF.A", "F-IF.B", "F-BF.A", "F-LE.A.2", "F-LE.B")),
 (U(2, "Exponential Functions"), M("N-RN.A", "A-SSE.B.3c", "F-IF.C.8b", "F-LE.A.1", "F-LE.A.3")),
 (U(3, "Quadratic Functions & Equations"), M("A-SSE.A", "A-SSE.B.3a", "A-SSE.B.3b", "A-APR.A", "A-APR.B.3", "A-REI.B.4", "F-IF.C.7a", "F-IF.C.8a", "N-RN.B")),
 (U(4, "Comparing & Selecting Functions"), M("F-IF.C.9", "F-LE.A.3", "F-BF.B.3", "S-ID.B.6", "S-ID.C")),
]
ALG2 = [
 (U(1, "Modeling with Functions"), M("A-CED.A", "F-IF.B", "F-BF.A.1", "F-LE.A", "S-ID.B.6")),
 (U(2, "Algebra of Functions"), M("F-BF.A.1b", "F-BF.A.1c", "F-BF.B", "A-APR.D", "A-REI.D.11")),
 (U(3, "Function Families"), M("A-SSE", "A-APR.B", "A-APR.C", "A-REI.A.2", "F-IF.C", "F-LE.A.4", "N-CN")),
 (U(4, "Trigonometric Functions"), M("F-TF")),
]
GEO = [
 (U(1, "Measurement in Data"), M("S-ID.A", "S-IC.A", "S-IC.B", "S-CP.A", "S-CP.B")),
 (U(2, "Tools of Geometric Measurement"), M("G-CO.A", "G-CO.C", "G-CO.D", "G-SRT.C", "G-GPE.B")),
 (U(3, "Congruent & Similar Figures"), M("G-CO.B", "G-SRT.A", "G-SRT.B", "G-C")),
 (U(4, "Two & Three Dimensions"), M("G-GMD", "G-MG")),
]
STATS = [
 (U(1, "One-Variable Data"), M("S-ID.A", "S-IC.B.3")),
 (U(2, "Probability & Distributions"), M("S-CP", "S-MD")),
 (U(3, "Inference: Proportions"), M("S-IC.A", "S-IC.B.4", "S-IC.B.5", "S-IC.B.6")),
 (U(4, "Inference: Means"), M("S-IC.B.4", "S-IC.B.5", "S-IC.B.6")),
 (U(5, "Regression Analysis"), M("S-ID.B", "S-ID.C")),
]
APPLIED = [
 ("Personal Finance", M("A-SSE.B.3c", "F-LE.A.2", "F-LE.B")),
 ("Measurement", M("N-Q.A", "G-MG")),
 ("Graphs & Data", M("F-IF.B.4", "S-ID.A", "S-ID.B")),
 ("Everyday Algebra", M("A-SSE.A.1", "A-CED.A", "A-REI.B.3")),
]

# ---------- Science (school units, NGSS codes) ----------
ES6 = [(U(1, "Earth, Sun & Moon Cycles"), ng("MS-ESS1-1", "MS-ESS1-2", "MS-ESS1-3")),
       (U(2, "Earth's Dynamic Systems"), ng("MS-ESS1-4", "MS-ESS2-1", "MS-ESS2-2", "MS-ESS2-3", "MS-ESS2-4", "MS-ESS2-5", "MS-ESS2-6", "MS-ESS3-2")),
       (U(3, "Human Impact & Regeneration"), ng("MS-ESS3-1", "MS-ESS3-3", "MS-ESS3-4", "MS-ESS3-5", "MS-ETS1-1", "MS-ETS1-2"))]
LS7 = [(U(1, "Cells to Organisms"), ng("MS-LS1-1", "MS-LS1-2", "MS-LS1-3", "MS-LS1-8")),
       (U(2, "Ecosystems & Matter Cycling"), ng("MS-LS1-6", "MS-LS1-7", "MS-LS2-1", "MS-LS2-2", "MS-LS2-3", "MS-LS2-4", "MS-LS2-5")),
       (U(3, "Genetics & Inherited Traits"), ng("MS-LS1-4", "MS-LS1-5", "MS-LS3-1", "MS-LS3-2", "MS-LS4-5")),
       (U(4, "Evolution & Natural Selection"), ng("MS-LS4-1", "MS-LS4-2", "MS-LS4-3", "MS-LS4-4", "MS-LS4-6"))]
PS8 = [(U(1, "Chemistry & Plants"), ng("MS-PS1-1", "MS-PS1-2", "MS-PS1-3", "MS-PS1-4", "MS-PS1-5", "MS-PS1-6")),
       (U(2, "Energy & Ecosystems"), ng("MS-PS3-1", "MS-PS3-2", "MS-PS3-3", "MS-PS3-4", "MS-PS3-5")),
       (U(3, "Forces & Engineering"), ng("MS-PS2-1", "MS-PS2-2", "MS-PS2-3", "MS-PS2-4", "MS-PS2-5", "MS-ETS1-1", "MS-ETS1-2", "MS-ETS1-3", "MS-ETS1-4")),
       (U(4, "Waves & Communication"), ng("MS-PS4-1", "MS-PS4-2", "MS-PS4-3"))]
BIO9 = [(U(1, "Ecosystem Dynamics"), ng("HS-LS2-1", "HS-LS2-2", "HS-LS2-3", "HS-LS2-4", "HS-LS2-5", "HS-LS2-6", "HS-LS2-7", "HS-LS2-8")),
        (U(2, "Cell Structure & Function"), ng("HS-LS1-1", "HS-LS1-2", "HS-LS1-3", "HS-LS1-4", "HS-LS1-5", "HS-LS1-6", "HS-LS1-7")),
        (U(3, "Genetics & Heredity"), ng("HS-LS3-1", "HS-LS3-2", "HS-LS3-3")),
        (U(4, "Biological Evolution"), ng("HS-LS4-1", "HS-LS4-2", "HS-LS4-3", "HS-LS4-4", "HS-LS4-5", "HS-LS4-6"))]
CHEM10 = [(U(1, "Matter & Energy"), ng("HS-PS1-3", "HS-PS3-1", "HS-PS3-2", "HS-PS3-4")),
          (U(2, "Water & Molecular Interactions"), ng("HS-PS1-1", "HS-PS1-3", "HS-PS2-6")),
          (U(3, "Quantitative Chemistry"), ng("HS-PS1-7")),
          (U(4, "Chemical Reactions"), ng("HS-PS1-2", "HS-PS1-4", "HS-PS1-5", "HS-PS1-6", "HS-PS1-8"))]

def numbered(*names, start=1, word="Unit"): return [(f"{word} {i}: {n}", []) for i, n in enumerate(names, start)]

AP_BIO = numbered("Chemistry of Life", "Cells", "Cellular Energetics", "Cell Communication & Cell Cycle", "Heredity",
                  "Gene Expression & Regulation", "Natural Selection", "Ecology")
AP_CHEM = numbered("Atomic Structure & Properties", "Compound Structure & Properties", "Properties of Substances & Mixtures",
                   "Chemical Reactions", "Kinetics", "Thermochemistry", "Equilibrium", "Acids & Bases", "Thermodynamics & Electrochemistry")
AP_ENV = numbered("The Living World: Ecosystems", "The Living World: Biodiversity", "Populations", "Earth Systems & Resources",
                  "Land & Water Use", "Energy Resources & Consumption", "Atmospheric Pollution", "Aquatic & Terrestrial Pollution", "Global Change")
AP_PHY = numbered("Kinematics", "Force & Translational Dynamics", "Work, Energy & Power", "Linear Momentum", "Torque & Rotational Dynamics",
                  "Energy & Momentum of Rotating Systems", "Oscillations", "Fluids")
AP_PSY = numbered("Science Practices & Research Methods", "Biological Bases of Behavior", "Cognition", "Development & Learning",
                  "Social Psychology & Personality", "Mental & Physical Health", start=0)
AP_CSP = numbered("Creative Development", "Data", "Algorithms & Programming", "Computer Systems & Networks", "Impact of Computing", word="Big Idea")
AP_PRE = numbered("Polynomial & Rational Functions", "Exponential & Logarithmic Functions", "Trigonometric & Polar Functions")
AP_CALC = numbered("Limits & Continuity", "Differentiation: Definition & Fundamental Properties", "Differentiation: Composite, Implicit & Inverse Functions",
                   "Contextual Applications of Differentiation", "Analytical Applications of Differentiation", "Integration & Accumulation of Change",
                   "Differential Equations", "Applications of Integration")
AP_STAT = numbered("Exploring One-Variable Data & Collecting Data", "Probability, Random Variables & Distributions",
                   "Inference for Categorical Data: Proportions", "Inference for Quantitative Data: Means", "Regression Analysis")

# ---------- English (school units; the grade's Common Core codes offered for every unit) ----------
EN6 = numbered("Narrative & Character", "Theme & Figurative Voice", "Keep Pushing", "Express Yourself Through Poetry", "Worth the Fight",
               "The Fact of the Matter", "Finding Common Ground", "Telling Your Story")
EN7 = numbered("Community & Belonging", "Brown Girl Dreaming", "Refugee", "School Electives: Which Matters More?", "The Giver")
EN8 = numbered("The Art of Suspense", "Conveying Courage", "Not That Different", "Contact Sports", "Twelve Angry Men") + [("Mini-unit: Second Chances", [])]
EN9 = numbered("Telling Details", "A Doll's House", "The Value of Work", "Of Mice and Men") + [("Workshop: Mending & Becoming", [])]
EN10 = numbered("Repairing Perspective", "The Moral of the Story Is…", "Your Voice Matters", "What Is Your Purpose?")
SEM = numbered("Question and Explore", "Understand and Analyze", "Evaluate Multiple Perspectives", "Synthesize Ideas", "Team, Transform, and Transmit", word="Big Idea")
LANG11 = numbered("Cultural Understanding: Context", "What Is True? Scrutinizing Propaganda in History", "Is My Utopia Your Dystopia? Convincing Arguments",
                  "Who Are You? Memoir & Perspective", "Repair & Regeneration: Resolutions", "Repair & Regeneration: Resilience", "What Is Love?",
                  "Mad as a March Hare: The Language of Mental Health", "Are You Qualified?")
LIT12 = numbered("Beowulf & Chaucer", "An Inspector Calls", "Macbeth", "Realism to Modernism", "WWI Literature", "Brave New World / 1984")
def eng(units, band, strands=("RL", "RI", "W", "SL", "L")): return units + [(ANY, ela_all(band, strands))]

# ---------- Social studies ----------
HIS6 = numbered("First Civilizations", "Ancient Egypt", "The Ancient Israelites", "The Ancient Greeks", "Greek Civilization", "Early India", "Early China")
HIS7 = numbered("Roman Civilization", "Early Islam", "Medieval Africa", "China in the Middle Ages", "Medieval Japan", "Medieval Europe")
GS8 = numbered("Medieval Europe to the Renaissance", "Reformation & Printing", "Exploration & Columbian Exchange", "The Enlightenment & Rights",
               "Geography & Human Life", "Culture, Migration & Globalization", "Global Issues & Research Project")
WHG9 = numbered("Geography", "Early Modern Period", "Modern Period", "Contemporary Period")
HUG = numbered("Thinking Geographically", "Population & Migration", "Cultural Patterns & Processes", "Political Patterns & Processes",
               "Agriculture & Rural Land Use", "Cities & Urban Land Use", "Industrial & Economic Development")
EURO = numbered("Renaissance & Exploration", "The Reformations", "Absolutism & Constitutionalism", "Scientific, Philosophical & Political Developments",
                "Conflict, Crisis & Reaction", "Industrialisation & Its Effects", "Imperialism & the Road to War", "Interwar Period & World War II",
                "Cold War, Decolonisation & Contemporary Europe")
COMP = numbered("Political Systems, Regimes & Governments", "Political Institutions", "Political Culture & Participation",
                "Party & Electoral Systems and Citizen Organisations", "Political & Economic Changes")
BUS = numbered("Businesses, Competition & New Ideas", "Marketing", "Personal Saving & Borrowing; Business Finance & Accounting", "Management and Strategy")

# Grade 8 History = US history (California HSS Grade 8 codes; short labels are BEE's own wording)
HSS = {"HSS-8.1": "Events before the founding and the roots of constitutional democracy",
       "HSS-8.2": "Principles of the Constitution; enumerated and implied federal powers",
       "HSS-8.3": "Foundations of the American political system and how citizens take part",
       "HSS-8.4": "Aspirations and ideals of the people of the new nation",
       "HSS-8.5": "Foreign policy of the early Republic",
       "HSS-8.6": "The Northeast, 1800 to the mid-1800s", "HSS-8.7": "The South, 1800 to the mid-1800s",
       "HSS-8.8": "The West, 1800 to the mid-1800s", "HSS-8.9": "Efforts to abolish slavery",
       "HSS-8.10": "Causes, key events and consequences of the Civil War",
       "HSS-8.11": "Reconstruction and its lasting consequences",
       "HSS-8.12": "Industrial Revolution: changes in the economy and society"}
def hss(*n): return [(f"HSS-8.{i}", HSS[f"HSS-8.{i}"]) for i in n]
US8 = [(U(1, "Founding the Nation"), hss(1)), (U(2, "The Constitution & Citizenship"), hss(2, 3)),
       (U(3, "The New Nation in the World"), hss(4, 5)), (U(4, "Regions of a Growing Nation"), hss(6, 7, 8)),
       (U(5, "Slavery & the Road to War"), hss(9)), (U(6, "The Civil War"), hss(10)),
       (U(7, "Reconstruction"), hss(11)), (U(8, "Industrial America"), hss(12))]

# ---------- French (one "French" course per grade holds several levels, so units carry their level) ----------
def lvl(prefix, *names): return [(f"{prefix} · U{i}: {n}", []) for i, n in enumerate(names, 1)]
BEG = lvl("Beginners (A1)", "Bonjour du monde", "Comment ça va ?", "Photo de classe", "C'est la fête !", "Drôle de famille", "C'est bon !")
A2 = lvl("French A2", "Nous parlons français / Tendance mode", "Amuse-toi bien", "Mon tour d'Europe", "Mon collège et moi", "Ma vie d'ado", "Action !")
LA910 = lvl("Lang. Acquisition G9-10", "Repairing Ourselves: Food, Health & Well-being", "Solidarity, Community & Action",
            "L'éducation pour tous, l'éducation pour la paix ?", "Comment aider notre planète, la Terre ?")
LA1112 = lvl("Lang. Acquisition G11-12", "Intouchables (film)", "No et moi (novel)")
LL67 = [("Lang & Lit G6-7 · U1: Robin des Bois", []), ("Lang & Lit G6-7 · U2: Les voyages extraordinaires d'Omar", [])]
LL8 = [("Lang & Lit G8 · U1: Parvana, une enfance en Afghanistan", []), ("Lang & Lit G8 · U2: Cheval de guerre", [])]
LL1011 = lvl("Lang & Lit G10-11", "Acting in Society: Individual & Power", "Satire: Criticizing Society", "Autobiography: Telling One's Story",
             "Poetic Visions of the World", "Scientific Progress & Dreams", "Is the Human Being Master of Nature ?")
APFR = numbered("Famille et communauté", "La quête de soi", "La vie contemporaine", "L'esthétique", "Les défis mondiaux", "La science et la technologie") + [("AP Project", [])]
ART = numbered("From Prehistory to Antiquity", "From the Middle Ages to the Renaissance", "From the Baroque to the Enlightenment",
               "The Nineteenth Century", "The Birth of Modern Art", "Contemporary Art")

KEEP_SAT = [("Reading and Writing: Information and Ideas", []), ("Reading and Writing: Craft and Structure", []), ("Reading and Writing: Expression of Ideas", []),
            ("Reading and Writing: Standard English Conventions", []), ("Math: Algebra", []), ("Math: Advanced Math", []),
            ("Math: Problem-Solving and Data Analysis", []), ("Math: Geometry and Trigonometry", [])]
CYBER = numbered("Introduction to Security", "Securing Spaces", "Securing Networks", "Securing Devices", "Securing Applications and Data")

BY_COURSE = {   # same units whatever the grade
 "Pre-AP Algebra 1": (SCHOOL_CC, ALG1), "Pre-AP Algebra 2": (SCHOOL_CC, ALG2),
 "Pre-AP Geometry with Statistics": (SCHOOL_CC, GEO), "Applied Geometry": (SCHOOL_CC, GEO),
 "Statistics": (SCHOOL_CC, STATS), "Applied Mathematics": (SCHOOL_CC, APPLIED),
 "AP Precalculus": (SCHOOL, AP_PRE), "AP Calculus AB": (SCHOOL, AP_CALC), "AP Statistics": (SCHOOL, AP_STAT),
 "Earth Science": (SCHOOL_NG, ES6), "Life Science": (SCHOOL_NG, LS7), "Physical Science": (SCHOOL_NG, PS8),
 "Pre-AP Biology": (SCHOOL_NG, BIO9), "Pre-AP Chemistry": (SCHOOL_NG, CHEM10),
 "AP Biology": (SCHOOL, AP_BIO), "AP Chemistry": (SCHOOL, AP_CHEM), "AP Environmental Science": (SCHOOL, AP_ENV),
 "AP Physics 1": (SCHOOL, AP_PHY), "AP Psychology": (SCHOOL, AP_PSY), "AP Computer Science Principles": (SCHOOL, AP_CSP),
 "Pre-AP English 1": (SCHOOL + " + Common Core 9-10 for any unit", eng(EN9, "9-10")),
 "Pre-AP English 2": (SCHOOL + " + Common Core 9-10 for any unit", eng(EN10, "9-10")),
 "English 10: AP Seminar": ("College Board big ideas + Common Core 9-10 for any unit", eng(SEM, "9-10", ("RI", "W", "SL"))),
 "AP English Language and Composition": (SCHOOL + " + Common Core 11-12 for any unit", eng(LANG11, "11-12", ("RI", "W", "SL", "L"))),
 "British Literature": (SCHOOL + " + Common Core 11-12 for any unit", eng(LIT12, "11-12")),
 "AP English Literature and Composition": (SCHOOL + " (shared with British Lit) + Common Core 11-12", eng(LIT12, "11-12")),
 "Pre-AP World History and Geography": (SCHOOL, WHG9), "AP Human Geography": (SCHOOL, HUG), "AP European History": (SCHOOL, EURO),
 "AP Comparative Government and Politics": (SCHOOL, COMP), "AP Business with Personal Finance": (SCHOOL, BUS),
 "Global Studies": (SCHOOL, GS8),
 "AP French": (SCHOOL, APFR), "AP French Language and Culture": (SCHOOL, APFR), "French Culture / Art History": (SCHOOL, ART),
 "SAT Prep": ("SAT content domains (College Board)", KEEP_SAT), "AP Cybersecurity": ("College Board AP units", CYBER),
}
BY_GRADE = {
 ("Grade 6", "Mathematics"): (SCHOOL + " + Common Core", ms_math(6)), ("Grade 7", "Mathematics"): (SCHOOL + " + Common Core", ms_math(7)),
 ("Grade 8", "Pre-Algebra"): (SCHOOL + " (Grade 8 Mathematics) + Common Core", ms_math(8)),
 ("Grade 6", "English"): (SCHOOL + " + Common Core 6 for any unit", eng(EN6, "6")),
 ("Grade 7", "English"): (SCHOOL + " + Common Core 7 for any unit", eng(EN7, "7")),
 ("Grade 8", "English"): (SCHOOL + " + Common Core 8 for any unit", eng(EN8, "8")),
 ("Grade 8", "History"): ("US Grade 8 history: California HSS codes (labels by BEE)", US8),
 ("Grade 6", "History"): (SCHOOL, HIS6), ("Grade 7", "History"): (SCHOOL, HIS7),
 ("Grade 6", "French"): (SCHOOL + " (both tracks)", BEG + LL67), ("Grade 7", "French"): (SCHOOL + " (both tracks)", BEG + LL67),
 ("Grade 8", "French"): (SCHOOL + " (both tracks)", BEG + A2 + LL8), ("Grade 9", "French"): (SCHOOL + " (Language Acquisition)", BEG + LA910),
 ("Grade 10", "French"): (SCHOOL + " (both tracks)", LA910 + LL1011), ("Grade 11", "French"): (SCHOOL + " (both tracks)", LA1112 + LL1011),
 ("Grade 12", "French"): (SCHOOL + " (Language Acquisition)", LA1112),
}

rows, empty = [], []
for g in cur["grades"]:
    for c in g["courses"]:
        key = (g["grade"], c["course"])
        hit = BY_GRADE.get(key) or BY_COURSE.get(c["course"])
        if not hit:
            empty.append(key); rows.append((g["grade"], c["subject"], c["course"], None, None, None, "Not on the roadmaps: please fill")); continue
        src, units = hit
        for uname, stds in units:
            if not stds: rows.append((g["grade"], c["subject"], c["course"], uname, None, None, src))
            for code, desc in stds: rows.append((g["grade"], c["subject"], c["course"], uname, code, desc, src))

wb = Workbook(); ws = wb.active; ws.title = "Units and standards"
ws.append(("Grade", "Subject", "Course", "Unit", "Standard code", "Standard description (optional)", "Note"))
F = Font(name="Arial", size=10); FB = Font(name="Arial", size=10, bold=True, color="FFFFFF"); FI = Font(name="Arial", size=10, italic=True, color="5A6672")
for i, w in enumerate((11, 20, 34, 52, 16, 80, 42), 1): ws.column_dimensions[chr(64 + i)].width = w
for cell in ws[1]: cell.font = FB; cell.fill = PatternFill("solid", fgColor="2F5A7E")
yellow = PatternFill("solid", fgColor="FFF2CC"); mist = PatternFill("solid", fgColor="EEF3F8")
prev = None
for r in rows:
    ws.append(r); n = ws.max_row
    for cell in ws[n]: cell.font = F; cell.alignment = Alignment(vertical="top", wrap_text=cell.column == 6)
    if r[6] and r[6].startswith("Not on the roadmaps"):
        for col in "DEF": ws[f"{col}{n}"].fill = yellow
    if r[3] == ANY:
        ws[f"D{n}"].font = FI; ws[f"D{n}"].fill = mist
    if (r[0], r[2]) != prev and prev:
        for cell in ws[n]: cell.border = Border(top=Side(style="thin", color="2F5A7E"))
    prev = (r[0], r[2])
ws.freeze_panes = "A2"; ws.auto_filter.ref = f"A1:G{ws.max_row}"

h = wb.create_sheet("About")
lines = [
 ("About this sheet (version 2: the school's roadmaps)", True),
 ("Units come from The Hive Academy's subject roadmaps (Maths, Science, English, Social Studies, French), in the school's own wording and order.", False),
 ("US codes sit under the units where they fit, so teachers can tag a question with a unit and, if they want, a standard.", False), ("", False),
 ("How to read it", True),
 ("One row = one standard. A unit with no code is fine: BEE then offers every code of that course.", False),
 ("'(any unit)' rows (English): the grade's Common Core codes, offered whichever unit is chosen, because English units are themes, not strands.", False),
 ("Maths units Grade 6–8 are the Common Core domains, as on the roadmap. High-school maths: the Common Core codes under each school unit are a suggested mapping; please check.", False),
 ("Science Grades 6–8, Pre-AP Biology and Pre-AP Chemistry: NGSS codes placed under the school's units. The short labels are BEE's own wording, not NGSS text.", False),
 ("French: the single 'French' course of each grade holds every level taught that year, so each unit starts with its level (Beginners, French A2, Lang & Lit…).", False),
 ("AP courses: the school's unit list (same as College Board's, sometimes with the school's own titles, e.g. AP European History, AP Business, AP French).", False),
 ("Grade 8 History (not on the roadmaps): US history, Grade 8 units built on California's History–Social Science standards HSS-8.1 to 8.12 (United States History and Geography: Growth and Conflict). Short labels are BEE's own wording.", False),
 ("Yellow rows: courses not on the roadmaps. Add their units, or leave them empty (teachers can still type a unit with 'Other…').", False), ("", False),
 ("Notices", True),
 ("Maths and English standards: © Copyright 2010 National Governors Association Center for Best Practices and Council of Chief State School Officers. All rights reserved.", False),
 ("NGSS is a registered trademark of WestEd. Neither WestEd nor the lead states and partners that developed the Next Generation Science Standards were involved in the production of this product, and do not endorse it.", False),
 ("AP and Pre-AP are trademarks registered by College Board, which is not affiliated with BEE.", False),
]
h.column_dimensions["A"].width = 130
for t, b in lines:
    h.append([t]); h.cell(h.max_row, 1).font = Font(name="Arial", size=11 if b else 10, bold=b)
    h.cell(h.max_row, 1).alignment = Alignment(wrap_text=True)
wb.save(out)
print(len(rows), "rows;", sum(1 for r in rows if r[4]), "standard rows;", len(empty), "courses not on the roadmaps:")
for e in empty: print("  ", *e)
for name, lst in [("ALG1", ALG1), ("ALG2", ALG2), ("GEO", GEO), ("STATS", STATS), ("APPLIED", APPLIED)]:
    print(name, [len(s) for _, s in lst])
