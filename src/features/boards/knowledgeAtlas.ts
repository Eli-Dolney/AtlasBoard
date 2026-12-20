import type { TemplateDef } from './mindmapTemplateData'

// A large starter map: fifteen fields of knowledge, their subfields, and the
// topics inside each (over 1,100 nodes). "# Field" starts a field; every other
// line is "Subfield: topic, topic, …".
const ATLAS = `
# 🔢 Mathematics
Algebra: Linear algebra, Group theory, Ring theory, Field theory, Polynomials, Matrices, Vector spaces, Boolean algebra
Analysis: Limits, Derivatives, Integrals, Series, Differential equations, Complex analysis, Fourier analysis, Measure theory
Geometry: Euclidean geometry, Trigonometry, Analytic geometry, Differential geometry, Topology, Fractals, Projective geometry, Non-Euclidean geometry
Number theory: Primes, Divisibility, Modular arithmetic, Diophantine equations, Continued fractions, Cryptographic number theory, Riemann zeta function, Perfect numbers
Probability: Random variables, Distributions, Bayes' theorem, Expected value, Law of large numbers, Central limit theorem, Markov chains, Stochastic processes
Statistics: Descriptive statistics, Sampling, Hypothesis testing, Regression, Confidence intervals, Bayesian inference, Experimental design, Time series
Discrete maths: Logic gates, Set theory, Combinatorics, Graph theory, Recurrence relations, Proof techniques, Automata, Game theory
Applied maths: Optimisation, Numerical methods, Linear programming, Dynamical systems, Chaos theory, Mathematical modelling, Signal processing, Information theory
# ⚛️ Physics
Classical mechanics: Newton's laws, Energy & work, Momentum, Rotational motion, Gravitation, Oscillations, Lagrangian mechanics, Fluid dynamics
Thermodynamics: Temperature, Heat transfer, Laws of thermodynamics, Entropy, Heat engines, Phase transitions, Statistical mechanics, Kinetic theory
Electromagnetism: Electric fields, Magnetic fields, Circuits, Maxwell's equations, Electromagnetic waves, Induction, Capacitance, Superconductivity
Optics & waves: Reflection, Refraction, Interference, Diffraction, Polarisation, Lasers, Sound waves, Doppler effect
Relativity: Special relativity, Time dilation, Mass–energy equivalence, General relativity, Spacetime, Gravitational waves, Black holes, Lorentz transformations
Quantum physics: Wave–particle duality, Uncertainty principle, Schrödinger equation, Quantum states, Entanglement, Tunnelling, Spin, Quantum field theory
Particles & nuclei: Standard Model, Quarks, Leptons, Bosons, Radioactivity, Fission, Fusion, Particle accelerators
Astrophysics: Stars, Stellar evolution, Galaxies, Big Bang, Dark matter, Dark energy, Exoplanets, Cosmic microwave background
# 🧪 Chemistry
Atomic structure: Atoms, Electron configuration, Periodic table, Isotopes, Ions, Periodic trends, Atomic orbitals, Spectroscopy
Bonding: Ionic bonds, Covalent bonds, Metallic bonds, Molecular geometry, Intermolecular forces, Hybridisation, Polarity, Resonance
Reactions: Stoichiometry, Reaction rates, Equilibrium, Acids & bases, Redox, Catalysis, Precipitation, Combustion
Organic chemistry: Hydrocarbons, Functional groups, Isomers, Polymers, Reaction mechanisms, Aromatic compounds, Alcohols, Carbonyl compounds
Physical chemistry: Thermochemistry, Chemical kinetics, Electrochemistry, Quantum chemistry, Surface chemistry, Colloids, Solutions, Gas laws
Biochemistry: Proteins, Carbohydrates, Lipids, Nucleic acids, Enzymes, Metabolism, ATP, Vitamins
Analytical chemistry: Titration, Chromatography, Mass spectrometry, NMR, pH measurement, Calibration, Sampling methods, Gravimetric analysis
Materials: Metals & alloys, Ceramic materials, Semiconductors, Composites, Nanomaterials, Glass, Crystals, Corrosion
# 🧬 Biology
Cell biology: Cell membrane, Nucleus, Mitochondria, Ribosomes, Cell cycle, Mitosis, Meiosis, Cell signalling
Genetics: DNA, RNA, Genes, Mutation, Inheritance, Gene expression, Epigenetics, Genomics
Evolution: Natural selection, Adaptation, Speciation, Common descent, Genetic drift, Fossil record, Phylogenetics, Coevolution
Ecology: Ecosystems, Food webs, Biodiversity, Populations, Nutrient cycles, Biomes, Succession, Conservation
Human body: Circulatory system, Nervous system, Digestive system, Respiratory system, Immune system, Endocrine system, Skeletal system, Muscular system
Microbiology: Bacteria, Viruses, Fungi, Archaea, Microbiome, Antibiotic resistance, Fermentation, Pathogens
Plants: Photosynthesis, Plant anatomy, Pollination, Seeds & germination, Plant hormones, Transpiration, Plant reproduction, Soil & roots
Animals: Invertebrates, Fish, Amphibians, Reptiles, Birds, Mammals, Animal behaviour, Migration patterns
# 🌍 Earth & Space
Geology: Plate tectonics, Rock cycle, Minerals, Volcanoes, Earthquakes, Erosion, Geologic time, Fossils
Weather: Layers of the atmosphere, Air pressure, Winds, Clouds, Precipitation types, Storms, Fronts, Forecasting
Climate: Climate zones, Greenhouse effect, Carbon cycle, Ice ages, Ocean currents, Climate change, El Niño, Climate models
Oceans: Tides, Waves, Ocean zones, Coral reefs, Deep sea, Salinity, Marine life, Sea level
Water & land: Rivers, Lakes, Groundwater, Glaciers, Deserts, Mountains, Soil, Water cycle
Solar system: Sun, Inner planets, Gas giants, Moons, Asteroids, Comets, Dwarf planets, Kuiper belt
Space exploration: Rockets, Satellites, Space stations, Moon landings, Mars missions, Space telescopes, Probes, Orbits
Natural resources: Fossil fuels, Solar energy, Wind energy, Hydropower, Nuclear energy, Geothermal energy, Mining, Recycling
# 💻 Computing
Programming: Variables & types, Control flow, Functions, Recursion, Object-oriented programming, Functional programming, Error handling, Testing
Data structures: Arrays, Linked lists, Stacks & queues, Hash tables, Trees, Heaps, Graphs, Tries
Algorithms: Sorting, Searching, Dynamic programming, Greedy algorithms, Divide and conquer, Graph algorithms, Big-O notation, Backtracking
Systems: Operating systems, Processes & threads, Memory management, File systems, Concurrency, Virtualisation, Compilers, Computer architecture
Networks: Internet protocols, HTTP, DNS, TCP/IP, Routing, Wireless, CDNs, WebSockets
Databases: Relational databases, SQL, NoSQL, Indexing, Transactions, Data modelling, Data warehouses, Caching
Web & apps: HTML & CSS, JavaScript, Front-end frameworks, APIs, Back-end services, Mobile apps, Accessibility, Performance
Security: Encryption, Authentication, Authorisation, Hashing, Threat modelling, Secure coding, Backups, Privacy
Artificial intelligence: Machine learning, Neural networks, Training data, Supervised learning, Reinforcement learning, Language models, Computer vision, Evaluation
# ⚙️ Engineering
Mechanical: Statics, Dynamics, Machines, Gears, Engines, Thermal design, Manufacturing, Robotics
Electrical: Voltage & current, Resistors, Transistors, Amplifiers, Motors, Power grids, Sensors, Microcontrollers
Civil: Structures, Bridges, Foundations, Concrete, Roads, Water supply, Surveying, Urban planning
Design process: Requirements, Sketching, CAD, Prototyping, Tolerances, Ergonomics, Design for manufacture, Failure analysis
Energy systems: Batteries, Solar panels, Wind turbines, Power plants, Energy storage, Efficiency, Smart grids, Electric vehicles
Transport: Cars, Trains, Ships, Aircraft, Aerodynamics, Navigation, Logistics, Traffic systems
Communication tech: Radio, Telephone, Fibre optics, Cellular networks, Satellite links, GPS, Broadcasting, Signal encoding
Making: Woodworking, Metalworking, 3D printing, Electronics kits, Soldering, Laser cutting, Tools & safety, Repair
# 🩺 Health & Medicine
Anatomy: Organs, Tissues, Bones, Muscles, Nerves, Blood vessels, Skin, Senses
Nutrition: Macronutrients, Micronutrients, Fibre, Hydration, Energy balance, Digestion, Food groups, Dietary patterns
Fitness: Strength training, Cardio, Flexibility, Recovery, Progressive overload, Heart rate zones, Posture, Injury prevention
Sleep: Sleep stages, Circadian rhythm, Sleep hygiene, Dreams, Naps, Sleep debt, Light exposure, Caffeine timing
Mental health: Stress, Anxiety, Mood, Resilience, Therapy approaches, Mindfulness, Burnout, Social connection
Disease: Infection, Chronic disease, Cancer basics, Heart disease, Diabetes, Allergies, Autoimmunity, Risk factors
Medicine: Diagnosis, Vaccines, Antibiotics, Surgery, Imaging, Clinical trials, Pharmacology, First aid
Public health: Epidemiology, Sanitation, Screening, Health policy, Prevention, Outbreaks, Health inequality, Life expectancy
# 🧠 Mind & Behaviour
Cognition: Attention, Perception, Memory, Language processing, Problem solving, Decision making, Mental models, Creativity
Learning science: Conditioning, Spaced repetition, Retrieval practice, Deliberate practice, Feedback, Transfer, Motivation, Metacognition
Biases: Confirmation bias, Anchoring, Availability heuristic, Loss aversion, Sunk cost, Hindsight bias, Overconfidence, Framing
Emotion: Basic emotions, Emotion regulation, Empathy, Mood & thinking, Fear, Joy, Anger, Emotional intelligence
Development: Infancy, Childhood, Adolescence, Adulthood, Ageing, Attachment, Moral development, Identity
Personality: Big Five traits, Temperament, Values, Strengths, Self-concept, Habits, Mindset, Grit
Social psychology: Conformity, Persuasion, Group dynamics, Prejudice, Cooperation, Leadership, Social norms, Attribution
Neuroscience: Neurons, Synapses, Brain regions, Neurotransmitters, Plasticity, Reward system, Sleep & the brain, Consciousness
# 🏺 History
Prehistory: Human origins, Stone Age, Migration out of Africa, Agriculture, Domestication, Early tools, Cave art, First settlements
Ancient world: Mesopotamia, Ancient Egypt, Indus Valley, Ancient China, Ancient Greece, Roman Empire, Persian Empire, Maya
Middle Ages: Byzantine Empire, Islamic Golden Age, Feudalism, Crusades, Mongol Empire, Black Death, Medieval trade, Mali Empire
Early modern: Renaissance, Printing press, Reformation, Age of Exploration, Scientific Revolution, Ottoman Empire, Mughal Empire, Atlantic slave trade
Revolutions: Enlightenment, American Revolution, French Revolution, Industrial Revolution, Haitian Revolution, Latin American independence, Revolutions of 1848, Meiji Restoration
Twentieth century: World War I, Russian Revolution, Great Depression, World War II, Cold War, Decolonisation, Civil rights movements, Space Race
Contemporary: Globalisation, Digital revolution, Fall of the Berlin Wall, European Union, Rise of China, Climate politics, Social media era, Pandemics
Doing history: Primary sources, Secondary sources, Chronology, Cause & consequence, Historiography, Archaeology, Oral history, Bias in sources
# 🏛️ Society
Economics: Supply & demand, Markets, Inflation, GDP, Unemployment, Trade, Incentives, Opportunity cost
Money & finance: Banking, Interest, Credit, Budgeting, Taxes, Insurance, Risk, Compound growth
Politics: Democracy, Elections, Constitutions, Political parties, Separation of powers, Federalism, Public policy, International relations
Law: Rights, Contracts, Criminal law, Civil law, Courts, Property, Intellectual property, Due process
Sociology: Culture, Institutions, Class, Family, Education systems, Urbanisation, Social change, Inequality
Geography: Maps, Population, Cities, Migration, Borders, Resources, Regions, Trade routes
Anthropology: Kinship, Rituals, Language families, Material culture, Belief systems, Ethnography, Cultural change, Human diversity
Business: Strategy, Marketing, Sales, Operations, Accounting, Management, Entrepreneurship, Negotiation
# 🦉 Philosophy
Logic: Arguments, Deduction, Induction, Fallacies, Validity & soundness, Paradoxes, Formal logic, Thought experiments
Ethics: Consequentialism, Deontology, Virtue ethics, Justice, Rights & duties, Applied ethics, Moral dilemmas, Meta-ethics
Knowledge: Belief & truth, Justification, Scepticism, Empiricism, Rationalism, Scientific method, Falsifiability, Paradigm shifts
Metaphysics: Existence, Personal identity, Causation, Free will, Time, Mind & body, Possibility, Universals
Political philosophy: Social contract, Liberty, Equality, Authority, Theories of democracy, Theories of property, Utopias, Civil disobedience
Traditions: Stoicism, Epicureanism, Confucianism, Buddhism, Existentialism, Pragmatism, Rationalist tradition, Analytic philosophy
Meaning: Purpose, Happiness, Mortality, Absurdity, Living by values, Wisdom, The good life, Gratitude
Thinkers: Socrates, Plato, Aristotle, Confucius, Descartes, Kant, Nietzsche, Simone de Beauvoir
# ✍️ Language & Literature
Linguistics: Phonetics, Grammar, Syntax, Semantics, Pragmatics, Language change, Writing systems, Dialects
Writing craft: Clarity, Structure, Voice, Editing, Storytelling, Metaphor, Dialogue, Persuasive writing
Literary forms: Novel, Short story, Poetry, Drama, Essay, Memoir, Myth, Fable
Literary devices: Theme, Symbolism, Irony, Foreshadowing, Point of view, Imagery, Allegory, Motif
World literature: Epic poetry, Greek tragedy, Shakespeare, The Russian novel, Magical realism, Literary modernism, Postcolonial literature, Haiku
Rhetoric: Ethos, Pathos, Logos, Speech structure, Debate, Framing an argument, Audience, Delivery
Learning languages: Vocabulary, Listening, Speaking, Reading, Immersion, Pronunciation, Grammar patterns, Language exchange
Media: Journalism, Interviewing, Fact-checking, Headlines, Visual storytelling, Podcasting, Public speaking, Media literacy
# 🎨 Arts
Visual art: Drawing, Painting, Sculpture, Printmaking, Colour theory, Composition, Perspective, Art movements
Graphic design: Typography, Layout, Grids, Branding, Iconography, Interface design, Motion design, Design principles
Music: Rhythm, Melody, Harmony, Scales, Chords, Song structure, Instruments, Music production
Film: Screenwriting, Cinematography, Film editing, Sound design, Directing, Genres, Lighting, Documentary
Photography: Exposure, Aperture, Shutter speed, ISO, Lenses, Framing, Natural light, Post-processing
Performing arts: Theatre, Dance, Opera, Improvisation, Stagecraft, Acting, Choreography, Circus arts
Architecture: Structure & form, Classical orders, Gothic, Modernist architecture, Vernacular building, Sustainable design, Urban space, Interiors
Craft: Ceramics, Textiles, Woodcraft, Jewellery, Bookbinding, Calligraphy, Glassblowing, Leatherwork
3D & games: Modelling, Texturing, Rigging, Animation, Rendering, Level design, Game mechanics, Visual effects
# 🧰 Life skills
Productivity: Prioritising, Time blocking, Deep work, Task capture, Weekly review, Saying no, Delegation, Energy management
Thinking tools: First principles, Second-order thinking, Inversion, Pareto principle, Occam's razor, Thinking in trade-offs, Probabilistic thinking, Checklists
Communication: Active listening, Giving feedback, Difficult conversations, Writing emails, Presenting, Asking questions, Storytelling at work, Conflict resolution
Personal finance: Budget, Emergency fund, Debt payoff, Saving rate, Retirement accounts, Insurance cover, Big purchases, Money habits
Home: Cooking basics, Meal planning, Cleaning routines, Home maintenance, Decluttering, Laundry, Gardening, Basic repairs
Relationships: Friendship, Partnership, Parenting, Boundaries, Trust, Apology & repair, Community, Networking
Career: Finding strengths, CV & portfolio, Job interviews, Negotiating pay, Mentorship, Managing up, Switching fields, Lifelong learning
Wellbeing: Routines, Rest, Play, Time in nature, Digital balance, Gratitude practice, Journaling, Purpose & values
`

function atlasOutline(): string {
  const lines = ['🌐 Map of Knowledge']
  for (const raw of ATLAS.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('# ')) {
      lines.push(`  ${line.slice(2)}`)
      continue
    }
    const split = line.indexOf(':')
    lines.push(`    ${line.slice(0, split).trim()}`)
    for (const topic of line.slice(split + 1).split(',')) lines.push(`      ${topic.trim()}`)
  }
  return lines.join('\n')
}

export const KNOWLEDGE_ATLAS: TemplateDef = {
  id: 'knowledge-atlas',
  name: 'Map of Knowledge',
  description: 'A ready-made second brain: 1,100+ topics across fifteen fields, cross-linked where ideas meet. Prune it, extend it, hang your own notes on it',
  icon: '🌐',
  category: 'Second brain',
  layout: 'cluster',
  outline: atlasOutline(),
  links: [
    ['Information theory', 'Entropy'],
    ['Game theory', 'Cooperation'],
    ["Bayes' theorem", 'Bayesian inference'],
    ['Graph theory', 'Graph algorithms'],
    ['Fourier analysis', 'Signal processing'],
    ['Linear algebra', 'Neural networks'],
    ['Markov chains', 'Language models'],
    ['Cryptographic number theory', 'Encryption'],
    ['Schrödinger equation', 'Quantum chemistry'],
    ['Fluid dynamics', 'Aerodynamics'],
    ['Semiconductors', 'Transistors'],
    ['Fusion', 'Stars'],
    ['Nucleic acids', 'DNA'],
    ['Photosynthesis', 'Carbon cycle'],
    ['Fossil record', 'Fossils'],
    ['Greenhouse effect', 'Fossil fuels'],
    ['Neurons', 'Neural networks'],
    ['Spaced repetition', 'Memory'],
    ['Loss aversion', 'Risk'],
    ['Circadian rhythm', 'Sleep & the brain'],
    ['Epidemiology', 'Sampling'],
    ['Scientific Revolution', 'Scientific method'],
    ['Printing press', 'Media literacy'],
    ['Industrial Revolution', 'Engines'],
    ['Stoicism', 'Resilience'],
    ['Compound growth', 'Saving rate'],
    ['Opportunity cost', 'Thinking in trade-offs'],
    ['Habits', 'Routines'],
    ['Storytelling', 'Screenwriting'],
    ['Colour theory', 'Electromagnetic waves'],
    ['Climate change', 'Climate politics'],
    ['Incentives', 'Reward system'],
    ['Persuasion', 'Ethos'],
    ['Deliberate practice', 'Instruments'],
    ['Space Race', 'Moon landings'],
    ['Agriculture', 'Soil'],
  ],
}
