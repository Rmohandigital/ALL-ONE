import {
  buildOfficialCurriculumSkeleton,
  getSemesterLabel,
  sanitizeFirestoreId,
} from '../utils/academicLogic';
import type {
  Branch,
  Curriculum,
  Programme,
  ProgrammeId,
  Subject,
  Topic,
  Unit,
} from '../types/academic';

interface RawTopicDef {
  title: string;
  content: string;
  subtopics?: string[];
  isImportant?: boolean;
}

interface RawUnitDef {
  unitNumber: number;
  title: string;
  summary: string;
  topics: RawTopicDef[];
}

interface RawSubjectDef {
  code: string;
  name: string;
  credits: number;
  semester: number;
  regulation: string;
  university: string;
  description: string;
  units: RawUnitDef[];
}

const makeTopics = (items: [string, string, string[]?, boolean?][]): RawTopicDef[] =>
  items.map(([title, content, subtopics, isImportant]) => ({
    title,
    content,
    subtopics: subtopics ?? [],
    isImportant: Boolean(isImportant),
  }));

// ---------------------------------------------------------------------------
// JNTUH B.Tech Common First-Year Subjects (R25 Framework, Sem I & II)
// ---------------------------------------------------------------------------
const JNTUH_COMMON_SEM1: RawSubjectDef[] = [
  {
    code: 'MA101BS',
    name: 'Matrices and Calculus',
    credits: 4,
    semester: 1,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Core engineering mathematics covering matrices, eigenvalues, single-variable and multivariable calculus.',
    units: [
      {
        unitNumber: 1,
        title: 'Matrices',
        summary: 'Rank of a matrix, Echelon and Normal forms, systems of linear equations, and Gauss elimination.',
        topics: makeTopics([
          ['Rank of a Matrix', 'Definition, Echelon form, Normal form (PAQ), and computation of rank.', ['Elementary transformations', 'Row echelon form', 'Normal form'], true],
          ['System of Linear Equations', 'Homogeneous and non-homogeneous linear systems, consistency criteria.', ['Gauss elimination', 'Gauss-Jordan method', 'Gauss-Seidel iteration'], true],
          ['Special Matrices', 'Inverse of a matrix, Hermitian, skew-Hermitian, and unitary matrices.', ['Orthogonal matrices', 'Unitary matrices']],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Eigenvalues and Eigenvectors',
        summary: 'Characteristic equations, Cayley-Hamilton theorem, diagonalization, and quadratic forms.',
        topics: makeTopics([
          ['Eigenvalues & Eigenvectors', 'Characteristic polynomial, properties, and finding eigenvectors.', ['Algebraic multiplicity', 'Geometric multiplicity'], true],
          ['Cayley-Hamilton Theorem', 'Statement, verification, finding inverse and higher powers of matrices.', ['Matrix powers', 'Inverse computation'], true],
          ['Diagonalization & Quadratic Forms', 'Orthogonal transformation and reduction to canonical form.', ['Index', 'Signature', 'Nature of quadratic form']],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Single Variable Calculus',
        summary: 'Mean value theorems, Taylor expansions, and improper integrals with Beta and Gamma functions.',
        topics: makeTopics([
          ['Mean Value Theorems', "Rolle's, Lagrange's, and Cauchy's mean value theorems with geometric meaning.", ['Geometrical interpretation', 'Inequalities'], true],
          ['Beta & Gamma Functions', 'Definitions, properties, relation between Beta and Gamma functions.', ['Evaluation of improper integrals'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Multivariable Calculus – Partial Differentiation',
        summary: 'Limits, continuity, partial derivatives, Jacobians, and maxima/minima of functions of two variables.',
        topics: makeTopics([
          ['Partial Derivatives & Chain Rule', 'Total derivative, implicit differentiation, and Euler theorem.', ['Homogeneous functions', 'Total differential']],
          ['Jacobians & Functional Dependence', 'Jacobian determinant properties and testing functional dependence.', ['Inverse Jacobians'], true],
          ['Maxima and Minima', 'Stationary points and Lagrange method of undetermined multipliers.', ['Hessian test', 'Constrained optimization'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Multivariable Calculus – Integration',
        summary: 'Double and triple integrals, change of order of integration, and polar/cylindrical coordinates.',
        topics: makeTopics([
          ['Double Integrals', 'Evaluation in Cartesian and polar coordinates and change of order.', ['Area calculation', 'Polar conversion'], true],
          ['Triple Integrals', 'Volume calculations using Cartesian, cylindrical, and spherical coordinates.', ['Change of variables']],
        ]),
      },
    ],
  },
  {
    code: 'CH102BS',
    name: 'Engineering Chemistry',
    credits: 3,
    semester: 1,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Water treatment, electrochemistry, corrosion, energy sources, polymers, and functional materials.',
    units: [
      {
        unitNumber: 1,
        title: 'Water and its Treatment',
        summary: 'Hardness of water, softening methods, boiler troubles, and potable water treatment.',
        topics: makeTopics([
          ['Hardness of Water', 'Temporary and permanent hardness, EDTA estimation method.', ['Units of hardness', 'Numerical problems'], true],
          ['Softening & Desalination', 'Ion-exchange process, reverse osmosis, and municipal chlorination.', ['Zeolite vs Ion exchange', 'Breakpoint chlorination'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Electrochemistry and Corrosion',
        summary: 'Electrode potentials, Nernst equation, batteries, fuel cells, and corrosion prevention.',
        topics: makeTopics([
          ['Nernst Equation & Electrodes', 'EMF calculation, calomel and glass electrodes, pH determination.', ['Reference electrodes', 'Concentration cells'], true],
          ['Corrosion & Control', 'Dry and wet corrosion mechanisms, cathodic protection, and electroplating.', ['Sacrificial anode', 'Impressed current'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Energy Sources',
        summary: 'Primary and secondary batteries, lithium-ion batteries, hydrogen-oxygen fuel cells, and fuels.',
        topics: makeTopics([
          ['Batteries & Fuel Cells', 'Lead-acid, Li-ion batteries, and proton exchange membrane fuel cells.', ['Working reactions', 'Applications'], true],
          ['Fuels & Combustion', 'Calorific value, proximate/ultimate analysis of coal, and biodiesel.', ['HCV and LCV', 'Octane/Cetane number']],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Polymers',
        summary: 'Classification, polymerization mechanisms, plastics, rubbers, and biodegradable polymers.',
        topics: makeTopics([
          ['Polymerization Mechanisms', 'Addition, condensation, and copolymerization with examples.', ['PVC', 'Bakelite', 'Nylon-6,6'], true],
          ['Elastomers & Conducting Polymers', 'Vulcanization of rubber, Buna-S, polyaniline, and biodegradable polymers.', ['PLA', 'Applications']],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Advanced Functional Materials',
        summary: 'Nanomaterials, smart materials, lubricants, and green chemistry principles.',
        topics: makeTopics([
          ['Nanomaterials & Composites', 'Carbon nanotubes, graphene, synthesis methods, and engineering uses.', ['Top-down vs bottom-up'], true],
          ['Lubricants & Green Chemistry', 'Viscosity index, flash/fire point, and 12 principles of green chemistry.', ['Atom economy']],
        ]),
      },
    ],
  },
  {
    code: 'EN103HS',
    name: 'English for Skill Enhancement',
    credits: 3,
    semester: 1,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Academic reading, professional writing, grammar, vocabulary building, and communication skills.',
    units: [
      {
        unitNumber: 1,
        title: 'Reading & Comprehension Skills',
        summary: 'Skimming, scanning, inference, and critical analysis of academic texts.',
        topics: makeTopics([
          ['Reading Strategies', 'Skimming, scanning, intensive and extensive reading techniques.', ['Note making', 'Summary writing'], true],
          ['Word Formation & Vocabulary', 'Prefixes, suffixes, synonyms, antonyms, and technical jargon.', ['Roots', 'Contextual meaning']],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Grammar & Sentence Structure',
        summary: 'Articles, prepositions, subject-verb agreement, tenses, and active/passive voice.',
        topics: makeTopics([
          ['Sentence Correction', 'Subject-verb concord, modifiers, parallelism, and tense consistency.', ['Common errors', 'Clauses'], true],
          ['Active & Passive Constructions', 'Converting statements and choosing voice for technical reports.', ['Formal tone']],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Paragraph & Essay Writing',
        summary: 'Topic sentences, coherence, cohesion, descriptive, analytical, and argumentative essays.',
        topics: makeTopics([
          ['Coherence & Cohesion', 'Discourse markers, paragraph unity, and logical organization.', ['Transitions', 'Outlining'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Professional Correspondence',
        summary: 'Formal letters, emails, resumes, cover letters, and statement of purpose.',
        topics: makeTopics([
          ['Formal Letters & Emails', 'Structure, etiquette, inquiry, and complaint letters.', ['Professional tone', 'Formatting'], true],
          ['Resume & Cover Letter', 'Chronological and functional resumes tailored for internships.', ['Action verbs']],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Technical Report Writing',
        summary: 'Abstracts, feasibility reports, progress reports, and citation practices.',
        topics: makeTopics([
          ['Report Structure & Formatting', 'Title page, abstract, methodology, findings, and recommendations.', ['Visual aids', 'Plagiarism avoidance'], true],
        ]),
      },
    ],
  },
  {
    code: 'CS105ES',
    name: 'Programming for Problem Solving',
    credits: 3,
    semester: 1,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Algorithmic thinking and structured programming in C including pointers, arrays, structures, and files.',
    units: [
      {
        unitNumber: 1,
        title: 'Overview of C, Selection & Repetition',
        summary: 'Algorithms, flowcharts, data types, operators, branching, and looping statements.',
        topics: makeTopics([
          ['Algorithms & Flowcharts', 'Problem-solving steps, pseudocode, compilation and execution cycle.', ['Linker', 'Loader', 'Syntax vs logical errors']],
          ['Data Types & Operators', 'Primitive types, precedence, associativity, and formatted I/O.', ['printf/scanf', 'Type casting'], true],
          ['Control Structures', 'if-else, switch, while, do-while, for loops, break and continue.', ['Nested loops', 'Pattern problems'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Top-Down Design, Functions & Pointers',
        summary: 'Modular programming, parameter passing, storage classes, and pointer arithmetic.',
        topics: makeTopics([
          ['Functions & Storage Classes', 'Function prototypes, call by value vs reference, auto/static/extern/register.', ['Scope', 'Lifetime'], true],
          ['Pointers & Dynamic Memory', 'Pointer arithmetic, pointers to functions, malloc, calloc, realloc, free.', ['Dangling pointer', 'Memory leak'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Arrays and Strings',
        summary: '1D and 2D arrays, matrix operations, and C string library functions.',
        topics: makeTopics([
          ['1D & 2D Arrays', 'Memory layout, passing arrays to functions, matrix addition/multiplication.', ['Row-major order'], true],
          ['String Handling', 'Null-terminated strings, strlen, strcpy, strcmp, strcat, and manual parsing.', ['Buffer safety']],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Recursion, Structures & Unions',
        summary: 'Recursive algorithms, user-defined structs, nested structs, unions, and enums.',
        topics: makeTopics([
          ['Recursion', 'Base case, stack frames, factorial, Fibonacci, and Tower of Hanoi.', ['Tail recursion', 'Iteration vs recursion'], true],
          ['Structures, Unions & Enums', 'Array of structures, self-referential structures, typedef, and memory layout.', ['Struct padding', 'Union sharing'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Files, Searching & Sorting',
        summary: 'Text and binary file I/O, linear/binary search, and basic sorting algorithms.',
        topics: makeTopics([
          ['File Handling in C', 'fopen, fclose, fprintf, fscanf, fread, fwrite, fseek, ftell.', ['Text vs binary files'], true],
          ['Searching & Sorting', 'Linear search, binary search, bubble sort, insertion sort, selection sort.', ['Time complexity comparison'], true],
        ]),
      },
    ],
  },
];

const JNTUH_COMMON_SEM2: RawSubjectDef[] = [
  {
    code: 'MA201BS',
    name: 'Ordinary Differential Equations and Vector Calculus',
    credits: 3,
    semester: 2,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'First-order and higher-order ODEs, Laplace transforms, and vector integral theorems.',
    units: [
      {
        unitNumber: 1,
        title: 'First-Order ODEs',
        summary: 'Exact, linear, and Bernoulli differential equations and orthogonal trajectories.',
        topics: makeTopics([
          ['Exact & Linear ODEs', 'Integrating factors, Bernoulli equations, and Newton law of cooling.', ['Growth and decay'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Higher-Order Linear ODEs',
        summary: 'Complementary functions, particular integrals, variation of parameters, and Cauchy-Euler equations.',
        topics: makeTopics([
          ['Constant Coefficient ODEs', 'Rules for finding PI for exponential, trig, and polynomial RHS.', ['Variation of parameters'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Laplace Transforms',
        summary: 'Forward and inverse Laplace transforms, shifting theorems, and solving ODEs.',
        topics: makeTopics([
          ['Transform Properties & Convolution', 'First/second shifting, unit step, Dirac delta, and convolution theorem.', ['Initial value problems'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Vector Differentiation',
        summary: 'Gradient, divergence, curl, directional derivatives, and irrotational/solenoidal fields.',
        topics: makeTopics([
          ['Gradient, Divergence & Curl', 'Physical interpretation, scalar potential, and vector identities.', ['Directional derivative'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Vector Integration',
        summary: "Line, surface, and volume integrals along with Green's, Stokes', and Gauss divergence theorems.",
        topics: makeTopics([
          ['Integral Theorems', "Verification and applications of Green's, Stokes', and Divergence theorems.", ['Work done by force'], true],
        ]),
      },
    ],
  },
  {
    code: 'PH202BS',
    name: 'Advanced Engineering Physics',
    credits: 3,
    semester: 2,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Quantum mechanics, semiconductors, optoelectronics, lasers, fiber optics, and magnetism.',
    units: [
      {
        unitNumber: 1,
        title: 'Quantum Mechanics',
        summary: 'Wave-particle duality, Schrodinger equation, particle in a 1D box, and tunneling.',
        topics: makeTopics([
          ['Schrodinger Wave Equation', 'Time-independent derivation, wave function interpretation, and 1D potential box.', ['de Broglie wavelength', 'Heisenberg uncertainty'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Semiconductor Physics',
        summary: 'Intrinsic/extrinsic semiconductors, Fermi level, Hall effect, and p-n junction diodes.',
        topics: makeTopics([
          ['Carrier Concentration & Hall Effect', 'Drift and diffusion currents, Hall coefficient, and mobility.', ['Direct vs indirect bandgap'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Optoelectronics & Lasers',
        summary: 'LEDs, photodiodes, solar cells, Einstein coefficients, Ruby and He-Ne lasers.',
        topics: makeTopics([
          ['Laser Principles', 'Spontaneous vs stimulated emission, population inversion, and optical resonator.', ['He-Ne laser', 'Semiconductor laser'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Fiber Optics',
        summary: 'Total internal reflection, numerical aperture, acceptance angle, and optical fiber losses.',
        topics: makeTopics([
          ['Optical Fiber Modes & Attenuation', 'Step-index vs graded-index fibers, dispersion, and applications.', ['Numerical aperture derivation'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Dielectric & Magnetic Properties',
        summary: 'Polarization, Clausius-Mossotti equation, hysteresis, and superconductors.',
        topics: makeTopics([
          ['Magnetism & Superconductivity', 'Ferromagnetism, domain theory, Meissner effect, Type I and Type II.', ['BCS basics'], true],
        ]),
      },
    ],
  },
  {
    code: 'EE204ES',
    name: 'Basic Electrical Engineering',
    credits: 3,
    semester: 2,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'DC/AC circuits, network theorems, single-phase transformers, electrical machines, and installations.',
    units: [
      {
        unitNumber: 1,
        title: 'D.C. Circuits',
        summary: 'Ohm and Kirchhoff laws, nodal/mesh analysis, and superposition/Thevenin theorems.',
        topics: makeTopics([
          ['Network Theorems', "KCL, KVL, Thevenin's, Norton's, and superposition theorem problems.", ['Maximum power transfer'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'A.C. Circuits',
        summary: 'Sinusoids, phasors, RMS/average values, RLC series/parallel circuits, and resonance.',
        topics: makeTopics([
          ['AC Resonance & Power Factor', 'Active, reactive, apparent power, and three-phase star/delta connections.', ['Phasor diagrams'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Transformers',
        summary: 'Ideal and practical single-phase transformers, losses, efficiency, and OC/SC tests.',
        topics: makeTopics([
          ['Transformer EMF & Efficiency', 'Equivalent circuit, voltage regulation, and auto-transformers.', ['All-day efficiency'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Electrical Machines',
        summary: 'DC motors, three-phase induction motors, and synchronous generators.',
        topics: makeTopics([
          ['Induction & DC Motors', 'Slip, torque-speed characteristics, and starting methods.', ['Rotating magnetic field'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Electrical Installations',
        summary: 'Switchgear, MCB, ELCB, earthing, batteries, and energy consumption calculations.',
        topics: makeTopics([
          ['Protection & Earthing', 'Fuse, MCB, MCCB, plate/pipe earthing, and power bill calculation.', ['Safety standards']],
        ]),
      },
    ],
  },
  {
    code: 'CS205ES',
    name: 'Data Structures',
    credits: 3,
    semester: 2,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Linear and non-linear data structures: linked lists, stacks, queues, trees, heaps, graphs, and sorting.',
    units: [
      {
        unitNumber: 1,
        title: 'Linked Lists, Stacks & Queues',
        summary: 'Singly, doubly, circular linked lists, stacks, expression evaluation, and circular queues.',
        topics: makeTopics([
          ['Linked Lists', 'Insertion, deletion, reversal, and comparison with arrays.', ['Singly vs doubly linked list'], true],
          ['Stacks & Queues', 'Infix to postfix conversion, balanced parentheses, circular queue, deque.', ['Priority queue'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Trees & Balanced BSTs',
        summary: 'Binary tree traversals, Binary Search Trees, AVL rotations, and Red-Black trees.',
        topics: makeTopics([
          ['Binary Trees & BST', 'Inorder, preorder, postorder traversals, BST insert/delete/search.', ['Recursive & iterative'], true],
          ['AVL & Self-Balancing Trees', 'Balance factor, LL, RR, LR, RL rotations, Red-Black & Splay overview.', ['Height guarantee'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Multiway Search Trees, Heaps & Hashing',
        summary: 'B-Trees, B+ Trees, binary heaps, priority queues, and collision resolution.',
        topics: makeTopics([
          ['B-Trees & B+ Trees', 'Order-m insertion, splitting, deletion, and database indexing use.', ['Disk access efficiency'], true],
          ['Hashing Techniques', 'Hash functions, chaining, linear/quadratic probing, double hashing.', ['Load factor'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Graphs & Advanced Sorting',
        summary: 'Adjacency lists/matrices, BFS, DFS, MST, shortest paths, and Radix/Heap/Shell sort.',
        topics: makeTopics([
          ['Graph Traversals & Algorithms', 'BFS, DFS, topological sort, Prim/Kruskal MST, Dijkstra shortest path.', ['Connected components'], true],
          ['Heap, Radix & Shell Sort', 'Build-heap procedure, radix digit passes, and complexity analysis.', ['Stability comparison'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Pattern Matching & Tries',
        summary: 'Naive, Boyer-Moore, KMP string matching algorithms, and standard/compressed tries.',
        topics: makeTopics([
          ['KMP & Boyer-Moore', 'LPS failure function, bad-character heuristic, and linear matching.', ['Preprocessing cost'], true],
          ['Tries & Suffix Arrays', 'Prefix lookup, dictionary storage, and compressed trie structure.', ['Autocomplete applications']],
        ]),
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Core B.Tech Computing Subjects (Shared cleanly across CSE / IT / AIML / DS)
// ---------------------------------------------------------------------------
const COMPUTING_SEM3: RawSubjectDef[] = [
  {
    code: 'CS301PC',
    name: 'Discrete Mathematics',
    credits: 3,
    semester: 3,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Logic, set theory, relations, algebraic structures, combinatorics, recurrence relations, and graph theory.',
    units: [
      {
        unitNumber: 1,
        title: 'Mathematical Logic',
        summary: 'Propositional logic, equivalences, normal forms, predicates, quantifiers, and inference.',
        topics: makeTopics([
          ['Propositional Equivalences & Normal Forms', 'Truth tables, tautologies, PDNF, PCNF, and rules of inference.', ['De Morgan laws', 'Direct/indirect proof'], true],
          ['Predicate Logic', 'Universal and existential quantifiers, nested quantifiers, and resolution.', ['Free vs bound variables']],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Set Theory, Relations & Lattices',
        summary: 'Equivalence relations, partial orders, Hasse diagrams, functions, and Boolean algebras.',
        topics: makeTopics([
          ['Relations & Hasse Diagrams', 'Reflexive, symmetric, transitive, equivalence classes, and posets.', ['Maximal/minimal elements'], true],
          ['Functions & Lattices', 'Injective, surjective, bijective functions, composition, and distributive lattices.', ['Pigeonhole principle']],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Algebraic Structures & Combinatorics',
        summary: 'Groups, rings, permutations, combinations, and inclusion-exclusion.',
        topics: makeTopics([
          ['Groups, Subgroups & Rings', 'Lagrange theorem, cyclic groups, cosets, homomorphisms, and integral domains.', ['Abelian groups'], true],
          ['Counting Principles', 'Permutations, combinations with repetition, binomial theorem.', ['Inclusion-exclusion']],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Recurrence Relations',
        summary: 'Generating functions, homogeneous and non-homogeneous recurrence relations.',
        topics: makeTopics([
          ['Solving Recurrences', 'Characteristic roots, generating functions, and Master theorem intuition.', ['Fibonacci & divide-conquer'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Graph Theory',
        summary: 'Isomorphism, Euler/Hamilton graphs, planar graphs, coloring, and spanning trees.',
        topics: makeTopics([
          ['Euler, Hamilton & Planar Graphs', 'Handshaking lemma, Kuratowski theorem, Euler formula, chromatic number.', ['Bipartite graphs', 'Graph coloring'], true],
        ]),
      },
    ],
  },
  {
    code: 'CS302PC',
    name: 'Computer Organization and Architecture',
    credits: 3,
    semester: 3,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'Digital representation, CPU microarchitecture, pipelining, memory hierarchy, cache, and I/O organization.',
    units: [
      {
        unitNumber: 1,
        title: 'Digital Computers & Register Transfer',
        summary: 'Number systems, RTL, bus transfers, arithmetic/logic microoperations, and basic computer instructions.',
        topics: makeTopics([
          ['RTL & Instruction Cycle', 'Fetch, decode, execute phases, addressing modes, and instruction formats.', ['CISC vs RISC'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Computer Arithmetic',
        summary: "Booth's multiplication, signed division, and IEEE-754 floating-point operations.",
        topics: makeTopics([
          ["Booth's Algorithm & IEEE-754", 'Signed 2s complement multiplication, restoring/non-restoring division, floating point.', ['Bias', 'Normalization'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Control Unit & Pipelining',
        summary: 'Hardwired vs microprogrammed control, instruction pipeline hazards, and superscalar basics.',
        topics: makeTopics([
          ['Pipeline Hazards', 'Structural, data, and control hazards; forwarding, stalling, branch prediction.', ['Speedup calculation'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Memory Hierarchy',
        summary: 'SRAM/DRAM, cache mapping techniques, replacement policies, and virtual memory.',
        topics: makeTopics([
          ['Cache Mapping & Hit Ratio', 'Direct, fully associative, and set-associative mapping; LRU & write-back.', ['AMAT calculation'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Input-Output Organization',
        summary: 'Programmed I/O, interrupt-driven I/O, DMA controller, and serial communication buses.',
        topics: makeTopics([
          ['Interrupts & DMA', 'Daisy chaining, priority interrupts, cycle stealing, and burst mode DMA.', ['Memory-mapped I/O'], true],
        ]),
      },
    ],
  },
  {
    code: 'CS303PC',
    name: 'Object Oriented Programming through Java',
    credits: 3,
    semester: 3,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'OOP fundamentals, inheritance, interfaces, exception handling, multithreading, collections, and JDBC.',
    units: [
      {
        unitNumber: 1,
        title: 'Java Basics & OOP Foundations',
        summary: 'JVM architecture, classes, objects, constructors, static members, and garbage collection.',
        topics: makeTopics([
          ['JVM, JDK & OOP Pillars', 'Encapsulation, abstraction, inheritance, polymorphism, bytecode portability.', ['final, static, this'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Inheritance, Packages & Interfaces',
        summary: 'Method overriding, dynamic dispatch, abstract classes, interfaces, and access modifiers.',
        topics: makeTopics([
          ['Runtime Polymorphism & Interfaces', 'Multiple inheritance via interfaces, default/static methods, package visibility.', ['Overloading vs overriding'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Exception Handling & Multithreading',
        summary: 'Checked/unchecked exceptions, custom exceptions, thread lifecycle, synchronization.',
        topics: makeTopics([
          ['Exceptions & Thread Safety', 'try-catch-finally, throw/throws, synchronized blocks, wait/notify, deadlock.', ['Runnable vs Thread'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Collections Framework & Generics',
        summary: 'ArrayList, LinkedList, HashSet, HashMap, Comparable/Comparator, and type parameters.',
        topics: makeTopics([
          ['Collections & Maps', 'Internal working of HashMap, iterators, generic classes and wildcards.', ['List vs Set vs Map'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Java I/O, GUI & JDBC',
        summary: 'Byte/character streams, Swing event handling, and database connectivity with PreparedStatement.',
        topics: makeTopics([
          ['Streams & JDBC Steps', 'Driver loading, Connection, PreparedStatement, ResultSet, SQL injection prevention.', ['Serialization'], true],
        ]),
      },
    ],
  },
  {
    code: 'CS304PC',
    name: 'Software Engineering',
    credits: 3,
    semester: 3,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'SDLC models, Agile, requirements engineering, UML design, testing strategies, and risk management.',
    units: [
      {
        unitNumber: 1,
        title: 'Process Models & Agile',
        summary: 'Waterfall, Incremental, Spiral, Prototyping, Scrum, and Kanban methodologies.',
        topics: makeTopics([
          ['SDLC & Agile Scrum', 'Model selection criteria, sprints, backlogs, ceremonies, and CMMI levels.', ['Waterfall vs Agile'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Requirements Engineering',
        summary: 'Functional/non-functional requirements, elicitation, SRS document structure, and validation.',
        topics: makeTopics([
          ['SRS & Use Cases', 'IEEE SRS template, requirement traceability, use case diagrams.', ['FR vs NFR'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Design Engineering & UML',
        summary: 'Modularity, cohesion, coupling, architectural styles, class/sequence/state diagrams.',
        topics: makeTopics([
          ['Cohesion, Coupling & Architecture', 'High cohesion, low coupling, MVC, layered, microservices overview.', ['UML class & sequence'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Software Testing Strategies',
        summary: 'Unit, integration, system, black-box, white-box, and cyclomatic complexity testing.',
        topics: makeTopics([
          ['Black-Box & White-Box Testing', 'Equivalence partitioning, boundary values, basis path testing, regression.', ['Alpha vs beta testing'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Risk Management & Quality',
        summary: 'RMMM plan, software metrics, SQA, ISO 9001, and maintenance categories.',
        topics: makeTopics([
          ['Risk & Metrics', 'Risk identification, mitigation, COCOMO estimation basics, maintenance types.', ['Corrective/Adaptive/Perfective']],
        ]),
      },
    ],
  },
  {
    code: 'CS305PC',
    name: 'Database Management Systems',
    credits: 3,
    semester: 3,
    regulation: 'R25',
    university: 'JNTUH',
    description: 'ER modeling, relational algebra, SQL, normalization, transactions, concurrency control, and indexing.',
    units: [
      {
        unitNumber: 1,
        title: 'Database Architecture & ER Model',
        summary: 'Three-schema architecture, data independence, entities, attributes, relationships, and mapping.',
        topics: makeTopics([
          ['ER & EER Modeling', 'Strong/weak entities, cardinality, participation, generalization/specialization.', ['Keys & constraints'], true],
        ]),
      },
      {
        unitNumber: 2,
        title: 'Relational Algebra & SQL',
        summary: 'Selection, projection, joins, division, DDL/DML, subqueries, views, and triggers.',
        topics: makeTopics([
          ['SQL Queries & Joins', 'Inner/outer joins, GROUP BY, HAVING, correlated subqueries, window basics.', ['Views & triggers'], true],
        ]),
      },
      {
        unitNumber: 3,
        title: 'Normalization & Schema Refinement',
        summary: 'Functional dependencies, closure, 1NF, 2NF, 3NF, BCNF, 4NF, and lossless join.',
        topics: makeTopics([
          ['Normal Forms (1NF to BCNF)', 'Identifying FDs, candidate keys, minimal cover, dependency preservation.', ['BCNF vs 3NF'], true],
        ]),
      },
      {
        unitNumber: 4,
        title: 'Transaction Management & Recovery',
        summary: 'ACID properties, serializability, 2PL, timestamp ordering, deadlocks, and ARIES recovery.',
        topics: makeTopics([
          ['ACID, Serializability & Locking', 'Conflict vs view serializability, strict 2PL, undo/redo write-ahead logging.', ['Checkpointing'], true],
        ]),
      },
      {
        unitNumber: 5,
        title: 'Storage & Indexing',
        summary: 'File organization, B+ Tree indexes, static/extendible hashing, and query optimization.',
        topics: makeTopics([
          ['B+ Tree Indexing & Hashing', 'Clustered vs unclustered indexes, sparse vs dense, cost estimation.', ['Query plans'], true],
        ]),
      },
    ],
  },
];

function makeSimpleSubject(
  code: string,
  name: string,
  credits: number,
  semester: number,
  regulation: string,
  university: string,
  description: string,
  unitDefs: [string, string, [string, string, boolean?][]][]
): RawSubjectDef {
  return {
    code,
    name,
    credits,
    semester,
    regulation,
    university,
    description,
    units: unitDefs.map(([title, summary, topics], idx) => ({
      unitNumber: idx + 1,
      title,
      summary,
      topics: topics.map(([tTitle, tContent, imp]) => ({
        title: tTitle,
        content: tContent,
        subtopics: [],
        isImportant: Boolean(imp),
      })),
    })),
  };
}

// Remaining Computing semesters (4–8)
const COMPUTING_SEM4: RawSubjectDef[] = [
  makeSimpleSubject('CS401PC', 'Operating Systems', 3, 4, 'R25', 'JNTUH', 'Process scheduling, synchronization, deadlocks, memory management, virtual memory, and file systems.', [
    ['OS Overview & Processes', 'System calls, PCB, context switching, threads, and CPU scheduling algorithms.', [['CPU Scheduling Algorithms', 'FCFS, SJF, Round Robin, Priority scheduling and Gantt chart analysis.', true]]],
    ['Process Synchronization', 'Critical section, Peterson solution, mutex, semaphores, and classical problems.', [['Producer-Consumer & Dining Philosophers', 'Race conditions, semaphores, monitors, and deadlock-free coordination.', true]]],
    ['Deadlocks', 'Coffman conditions, RAG, Banker algorithm, detection, and recovery.', [["Banker's Algorithm", 'Safe state check, resource request algorithm, and deadlock prevention.', true]]],
    ['Memory Management & Virtual Memory', 'Paging, segmentation, TLB, demand paging, page replacement, and thrashing.', [['Page Replacement Algorithms', 'FIFO, Optimal, LRU page fault calculations and Belady anomaly.', true]]],
    ['File Systems & Disk Scheduling', 'Allocation methods, directory structures, FCFS/SSTF/SCAN/C-SCAN disk scheduling.', [['File Allocation & Disk Scheduling', 'Contiguous, linked, indexed allocation and seek time optimization.', true]]],
  ]),
  makeSimpleSubject('CS402PC', 'Design and Analysis of Algorithms', 3, 4, 'R25', 'JNTUH', 'Asymptotic analysis, divide and conquer, greedy, dynamic programming, backtracking, and NP-completeness.', [
    ['Asymptotic Analysis & Divide-Conquer', 'Big-O, Omega, Theta notations, recurrence solving, merge sort, quick sort, Strassen.', [['Asymptotic Notations & Master Theorem', 'Solving divide-and-conquer recurrences and comparing sorting complexities.', true]]],
    ['Greedy Method', 'Knapsack, job sequencing, optimal merge, Huffman coding, Prim, Kruskal, Dijkstra.', [['Greedy MST & Shortest Path', 'Proof of optimality and step-by-step trace for Prim, Kruskal, and Dijkstra.', true]]],
    ['Dynamic Programming', '0/1 knapsack, matrix chain multiplication, LCS, Floyd-Warshall, TSP, Bellman-Ford.', [['DP Formulation & Memoization', 'Optimal substructure, overlapping subproblems, LCS, and 0/1 Knapsack tables.', true]]],
    ['Backtracking & Branch-and-Bound', 'N-Queens, graph coloring, subset sum, Hamiltonian cycle, and LC branch-and-bound.', [['N-Queens & State Space Tree', 'Pruning infeasible branches in backtracking and bound functions in B&B.', true]]],
    ['NP-Hard & NP-Complete', 'P, NP, polynomial reductions, Cook theorem, SAT, vertex cover, and clique.', [['P vs NP & Reductions', 'Proving NP-completeness using polynomial-time many-one reductions.', true]]],
  ]),
  makeSimpleSubject('CS403PC', 'Formal Languages and Automata Theory', 3, 4, 'R25', 'JNTUH', 'DFA, NFA, regular expressions, CFG, PDA, Turing machines, and decidability.', [
    ['Finite Automata', 'DFA, NFA, epsilon-NFA, subset construction, and Myhill-Nerode minimization.', [['NFA to DFA & Minimization', 'Formal 5-tuple definitions, transition tables, and state reduction.', true]]],
    ['Regular Expressions & Grammars', 'Pumping lemma for regular languages, closure properties, and Arden theorem.', [['Pumping Lemma for Regular Sets', 'Proving non-regularity and converting between RE and FA.', true]]],
    ['Context-Free Grammars', 'Derivations, parse trees, ambiguity, CNF, GNF, and pumping lemma for CFLs.', [['CFG Simplification & CNF', 'Removing useless/null/unit productions and converting to Chomsky Normal Form.', true]]],
    ['Pushdown Automata', 'Acceptance by final state vs empty stack, equivalence of PDA and CFG.', [['PDA Construction', 'Designing PDAs for balanced parentheses, palindromes, and a^n b^n.', true]]],
    ['Turing Machines & Decidability', 'TM design, Universal TM, Church-Turing thesis, halting problem, Rice theorem.', [['Halting Problem & Undecidability', 'Proof by diagonalization and classes of recursively enumerable languages.', true]]],
  ]),
  makeSimpleSubject('MA404BS', 'Probability and Statistics', 3, 4, 'R25', 'JNTUH', 'Probability distributions, sampling, hypothesis testing, correlation, and regression.', [
    ['Probability & Random Variables', 'Bayes theorem, discrete and continuous random variables, PMF, PDF, expectation.', [['Bayes Theorem & Distributions', 'Conditional probability, mean, variance, and moment generating functions.', true]]],
    ['Standard Distributions', 'Binomial, Poisson, Normal, Exponential distributions and applications.', [['Normal Distribution Problems', 'Standard Z-score tables, continuity correction, and Poisson approximation.', true]]],
    ['Sampling & Estimation', 'Central Limit Theorem, point and interval estimation, confidence intervals.', [['Confidence Intervals', 'Large and small sample estimation for population means and proportions.', true]]],
    ['Hypothesis Testing', 'Null/alternative hypotheses, z-test, t-test, F-test, and Chi-square goodness of fit.', [['Tests of Significance', 'Critical region, p-value, Type I & II errors, and ANOVA basics.', true]]],
    ['Correlation & Regression', 'Karl Pearson coefficient, rank correlation, linear and multiple regression lines.', [['Regression Analysis', 'Method of least squares and interpreting R-squared fit.', true]]],
  ]),
];

const COMPUTING_SEM5: RawSubjectDef[] = [
  makeSimpleSubject('CS501PC', 'Computer Networks', 3, 5, 'R22', 'JNTUH', 'OSI/TCP-IP layers, framing, error control, routing, TCP/UDP congestion control, and DNS/HTTP.', [
    ['Physical & Reference Models', 'OSI 7-layer vs TCP/IP, topologies, transmission media, switching techniques.', [['OSI vs TCP/IP Model', 'Layer responsibilities, encapsulation, packet vs circuit switching.', true]]],
    ['Data Link Layer', 'Framing, CRC, Hamming code, Stop-and-Wait, Go-Back-N, Selective Repeat, CSMA/CD.', [['CRC & Sliding Window Protocols', 'Error detection/correction math and ARQ throughput calculations.', true]]],
    ['Network Layer & Routing', 'IPv4/IPv6 addressing, CIDR subnetting, distance vector, link state, BGP, NAT.', [['Subnetting & Routing Algorithms', 'FLSM/VLSM subnet calculations, Dijkstra link-state, Bellman-Ford RIP.', true]]],
    ['Transport Layer', 'UDP vs TCP, 3-way handshake, flow control, slow start, congestion avoidance.', [['TCP Congestion Control', 'AIMD, fast retransmit, fast recovery, sliding window headers.', true]]],
    ['Application Layer', 'DNS, HTTP/HTTPS, SMTP, IMAP, FTP, DHCP, and TLS overview.', [['HTTP, DNS & Email Protocols', 'Recursive vs iterative DNS lookup, stateless HTTP/2, REST basics.', true]]],
  ]),
  makeSimpleSubject('CS502PC', 'Web Technologies', 3, 5, 'R22', 'JNTUH', 'HTML5, CSS3, JavaScript, React/REST fundamentals, Node/Servlets, JSON, and security.', [
    ['HTML5 & CSS3', 'Semantic markup, forms, accessibility, Flexbox, Grid, responsive design.', [['Responsive Layouts & Semantics', 'Accessible form design, CSS Grid/Flexbox, and media queries.', true]]],
    ['JavaScript & DOM', 'ES6+, closures, promises, async/await, event bubbling, Fetch API.', [['Async JS & Event Loop', 'Callbacks, Promises, async/await, and DOM manipulation.', true]]],
    ['Backend APIs & REST', 'HTTP methods, status codes, Express/Servlet routing, middleware, JSON.', [['REST API Design', 'CRUD endpoints, input validation, pagination, and error handling.', true]]],
    ['Database Integration', 'Connecting web backends with SQL/NoSQL, parameterized queries, ORM.', [['Security & Injection Prevention', 'XSS, CSRF, SQL injection protection, and password hashing.', true]]],
    ['Deployment & Performance', 'Bundling, caching headers, CORS, HTTPS, and state management.', [['CORS & Production Hardening', 'Environment variables, rate limiting, and Core Web Vitals.', true]]],
  ]),
  makeSimpleSubject('CS503PC', 'Artificial Intelligence', 3, 5, 'R22', 'JNTUH', 'Intelligent agents, uninformed/informed search, adversarial games, knowledge representation, and planning.', [
    ['Agents & Search Strategies', 'PEAS, BFS, DFS, UCS, IDS, greedy best-first, and A* search admissibility.', [['A* Search & Heuristics', 'Admissibility, consistency, heuristic evaluation, and state space search.', true]]],
    ['Adversarial Search & CSP', 'Minimax, alpha-beta pruning, constraint satisfaction, backtracking.', [['Alpha-Beta Pruning', 'Game tree evaluation, cutoffs, AC-3 arc consistency.', true]]],
    ['Knowledge Representation & Logic', 'First-order logic, unification, forward/backward chaining, resolution.', [['Resolution Refutation in FOL', 'Converting sentences to CNF clauses and proving entailment.', true]]],
    ['Uncertainty & Bayesian Networks', 'Probability reasoning, conditional independence, D-separation, exact inference.', [['Bayesian Belief Networks', 'Joint probability factorization and diagnostic inference.', true]]],
    ['Classical Planning & Learning', 'STRIPS, partial-order planning, decision trees, and reinforcement learning intro.', [['Planning Graphs & MDPs', 'Bellman equation intuition and exploration vs exploitation.', true]]],
  ]),
];

const COMPUTING_SEM6: RawSubjectDef[] = [
  makeSimpleSubject('CS601PC', 'Machine Learning', 3, 6, 'R22', 'JNTUH', 'Supervised, unsupervised learning, regression, SVMs, neural networks, ensembles, and evaluation.', [
    ['Foundations & Linear Models', 'Bias-variance tradeoff, gradient descent, linear & logistic regression, regularization.', [['Bias-Variance & Regularization', 'Overfitting, L1/L2 Ridge/Lasso, and closed-form vs SGD.', true]]],
    ['Decision Trees & Naive Bayes', 'Entropy, information gain, Gini index, pruning, Gaussian/Multinomial Naive Bayes.', [['ID3/C4.5 Decision Trees', 'Entropy and information gain calculations on tabular datasets.', true]]],
    ['SVMs & Kernel Methods', 'Margin maximization, hinge loss, RBF/polynomial kernels, k-NN.', [['SVM & Kernel Trick', 'Support vectors, soft margin C parameter, and dual formulation.', true]]],
    ['Neural Networks & Ensembles', 'Backpropagation, activations, bagging, Random Forest, boosting, XGBoost.', [['Backpropagation & Ensembles', 'Chain-rule gradients, variance reduction, and ROC-AUC evaluation.', true]]],
    ['Unsupervised Learning', 'K-Means, hierarchical clustering, DBSCAN, PCA dimensionality reduction.', [['K-Means & PCA', 'Elbow method, silhouette score, covariance eigenvectors.', true]]],
  ]),
  makeSimpleSubject('CS602PC', 'Compiler Design', 3, 6, 'R22', 'JNTUH', 'Lexical analysis, LL/LR parsing, syntax-directed translation, intermediate code, and optimization.', [
    ['Lexical Analysis', 'Tokens, lexemes, regular definitions, Lex/Flex, buffering.', [['Lexical Analyzer Phases', 'Compiler phases, symbol table, input buffering, NFA transitions.', true]]],
    ['Top-Down & Bottom-Up Parsing', 'FIRST/FOLLOW sets, LL(1), shift-reduce, SLR, CLR, LALR parsers.', [['LL(1) & LR Parsing Tables', 'Eliminating left recursion, constructing parsing tables and conflicts.', true]]],
    ['Syntax-Directed Translation', 'S-attributed/L-attributed definitions, inherited/synthesized attributes, ASTs.', [['Three-Address Code', 'Quadruples, triples, indirect triples, and backpatching.', true]]],
    ['Runtime Environments', 'Activation records, stack allocation, parameter passing, garbage collection.', [['Activation Trees & Scoping', 'Static vs dynamic links and heap memory management.', true]]],
    ['Code Optimization & Generation', 'Basic blocks, DAGs, peephole optimization, register allocation, graph coloring.', [['Loop & DAG Optimizations', 'Common subexpression elimination, dead code removal, instruction selection.', true]]],
  ]),
  makeSimpleSubject('CS603PC', 'Cloud Computing', 3, 6, 'R22', 'JNTUH', 'Service/deployment models, virtualization, containers, cloud storage, serverless, and security.', [
    ['Cloud Models & Architecture', 'IaaS, PaaS, SaaS, public/private/hybrid, elasticity, NIST model.', [['Service & Deployment Models', 'Shared responsibility model, CAP theorem, and SLA metrics.', true]]],
    ['Virtualization & Containers', 'Hypervisors Type 1/2, Docker images, container orchestration with Kubernetes.', [['VMs vs Containers', 'Isolation, namespaces, cgroups, pods, services, and autoscaling.', true]]],
    ['Storage & Networking', 'Object/block/file storage, CDNs, VPCs, load balancers, IAM.', [['Cloud Architecture Patterns', 'Multi-region failover, auto-scaling groups, stateless microservices.', true]]],
    ['Serverless & DevOps', 'FaaS, CI/CD pipelines, infrastructure as code, observability.', [['CI/CD & Monitoring', 'Logs, metrics, tracing, blue-green and canary deployments.', true]]],
    ['Cloud Security & Cost', 'Zero trust, encryption at rest/transit, KMS, FinOps cost optimization.', [['Security & Compliance', 'Least privilege IAM, secret rotation, and DDoS mitigation.', true]]],
  ]),
];

const COMPUTING_SEM7: RawSubjectDef[] = [
  makeSimpleSubject('CS701PC', 'Cryptography and Network Security', 3, 7, 'R22', 'JNTUH', 'Symmetric/asymmetric ciphers, AES, RSA, hashing, digital signatures, PKI, and network defense.', [
    ['Classical & Symmetric Ciphers', 'CIA triad, substitution/transposition, DES, AES rounds, modes of operation.', [['AES Structure & Modes', 'SubBytes, ShiftRows, MixColumns, ECB/CBC/GCM security.', true]]],
    ['Asymmetric Cryptography', 'Number theory, Euler totient, RSA, Diffie-Hellman key exchange, ECC.', [['RSA & Diffie-Hellman Math', 'Key generation, modular exponentiation, and MITM prevention.', true]]],
    ['Integrity, Hashing & Signatures', 'SHA-256, HMAC, digital signatures, X.509 certificates, PKI.', [['HMAC & Digital Signatures', 'Collision resistance, non-repudiation, and certificate authorities.', true]]],
    ['Authentication & Web Security', 'Kerberos, OAuth2/JWT, TLS 1.3 handshake, SSH.', [['TLS 1.3 & Token Auth', 'Key derivation, forward secrecy, and session protection.', true]]],
    ['System Security & Firewalls', 'IDS/IPS, packet filtering, WAF, malware defense, Zero Trust.', [['Firewall Architectures', 'Stateful vs stateless inspection, DMZ, and incident response.', true]]],
  ]),
  makeSimpleSubject('CS702PC', 'Distributed Systems', 3, 7, 'R22', 'JNTUH', 'Logical clocks, consensus, Raft/Paxos, replication, RPC, and fault tolerance.', [
    ['Models & Communication', 'RPC, gRPC, message queues, sync vs async networks, partial failures.', [['RPC & Messaging Patterns', 'Idempotency, retries, backpressure, and dead-letter queues.', true]]],
    ['Time & Global State', 'NTP, Lamport timestamps, vector clocks, Chandy-Lamport snapshot.', [['Lamport & Vector Clocks', 'Happens-before ordering and detecting concurrent events.', true]]],
    ['Consensus & Coordination', 'Leader election, Raft log replication, Paxos intuition, distributed locks.', [['Raft Consensus', 'Term numbers, leader election, log matching, safety invariants.', true]]],
    ['Replication & Consistency', 'Linearizability, eventual consistency, quorum reads/writes, CRDTs.', [['CAP & Consistency Models', 'R+W>N quorum systems and conflict resolution strategies.', true]]],
    ['Transactions & Fault Tolerance', '2PC, Saga pattern, checkpointing, Byzantine fault tolerance basics.', [['Two-Phase Commit vs Saga', 'Handling coordinator crashes and compensating transactions.', true]]],
  ]),
];

const COMPUTING_SEM8: RawSubjectDef[] = [
  makeSimpleSubject('CS801PC', 'DevOps and System Design', 3, 8, 'R22', 'JNTUH', 'Scalable architecture, observability, SRE reliability engineering, automated testing, and major project methodology.', [
    ['System Design Fundamentals', 'Latency vs throughput, caching strategies, sharding, consistent hashing.', [['Scalability & Caching', 'Read-through/write-back caches, horizontal sharding, rate limiters.', true]]],
    ['CI/CD & Infrastructure as Code', 'GitOps, declarative infra, Terraform patterns, artifact signing.', [['Pipeline Automation', 'Build-test-deploy stages, rollback strategies, immutable builds.', true]]],
    ['Observability & SRE', 'SLIs, SLOs, error budgets, distributed tracing, structured logging.', [['SLOs & Incident Response', 'Alerting without fatigue, blameless postmortems, chaos testing.', true]]],
    ['Security & Compliance', 'Supply chain security, SBOM, secret scanning, container hardening.', [['DevSecOps Practices', 'Shift-left scanning, least-privilege service accounts.', true]]],
    ['Capstone Architecture Review', 'End-to-end documentation, load testing, capacity planning, ethics.', [['Production Readiness', 'Designing maintainable systems with clear trade-off records.', true]]],
  ]),
];

// Branch-specific specialization subjects for B.Tech branches
const AIML_SPECIAL: RawSubjectDef[] = [
  makeSimpleSubject('AI501PC', 'Deep Learning', 3, 5, 'R22', 'JNTUH', 'CNNs, RNNs, LSTMs, Transformers, attention mechanisms, and generative models.', [
    ['Feedforward Networks & Optimizers', 'Backprop, BatchNorm, Dropout, Adam, learning rate schedules.', [['Vanishing Gradients & Optimizers', 'ReLU variants, Xavier/He init, Adam vs SGD momentum.', true]]],
    ['Convolutional Neural Networks', 'Convolutions, pooling, ResNet skip connections, transfer learning.', [['CNN Architectures', 'Parameter counts, receptive fields, residual learning.', true]]],
    ['Sequence Models (RNN/LSTM)', 'BPTT, gated cells, BiLSTM, seq2seq encoder-decoder.', [['LSTM Gates', 'Forget, input, and output gates mitigating vanishing gradients.', true]]],
    ['Transformers & Attention', 'Scaled dot-product self-attention, multi-head attention, positional encoding.', [['Transformer Architecture', 'Encoder-decoder stacks, BERT vs GPT pretraining objectives.', true]]],
    ['Generative Models & Deployment', 'Autoencoders, VAEs, diffusion basics, quantization, ONNX.', [['Quantization & Fine-Tuning', 'LoRA efficiency, evaluation metrics, hallucination mitigation.', true]]],
  ]),
  makeSimpleSubject('AI601PC', 'Natural Language Processing', 3, 6, 'R22', 'JNTUH', 'Tokenization, embeddings, syntactic parsing, RAG, and LLM evaluation.', [
    ['Text Processing & N-Grams', 'BPE tokenization, stemming, smoothing, perplexity.', [['Tokenization & Perplexity', 'Subword tokenization and evaluating language models.', true]]],
    ['Word Embeddings', 'TF-IDF, Word2Vec Skip-gram/CBOW, GloVe, cosine similarity.', [['Word2Vec & Semantic Vectors', 'Distributional hypothesis and negative sampling.', true]]],
    ['Sequence Labeling & Parsing', 'POS tagging, NER, HMMs, CRFs, dependency parsing.', [['NER & Tagging', 'Viterbi decoding and BIO tagging schemes.', true]]],
    ['Modern LLMs & RAG', 'Instruction tuning, retrieval-augmented generation, vector search.', [['RAG Pipeline Design', 'Chunking, dense embeddings, reranking, grounding.', true]]],
    ['Evaluation & Ethics', 'BLEU, ROUGE, BERTScore, bias, toxicity, safety guardrails.', [['NLP Evaluation Metrics', 'Matching metrics to summarization, QA, and translation.', true]]],
  ]),
];

const DS_SPECIAL: RawSubjectDef[] = [
  makeSimpleSubject('DS501PC', 'Data Wrangling and Visualization', 3, 5, 'R22', 'JNTUH', 'Exploratory analysis, missing data imputation, feature engineering, and visual storytelling.', [
    ['Data Collection & Cleaning', 'Parsing CSV/JSON/SQL, handling nulls, duplicates, outlier detection.', [['Imputation & Outliers', 'IQR, Z-score, median/KNN imputation, schema validation.', true]]],
    ['Feature Engineering', 'Scaling, encoding, binning, date-time features, leakage prevention.', [['Avoiding Data Leakage', 'Train-test split discipline and pipeline transforms.', true]]],
    ['Exploratory Data Analysis', 'Summary statistics, correlation heatmaps, distribution skew.', [['Multivariate EDA', 'Pair plots, confounding factors, Simpson paradox.', true]]],
    ['Visual Design Principles', 'Perceptual channels, chart selection, accessible color palettes.', [['Choosing the Right Chart', 'Time-series, distributions, composition, and comparison.', true]]],
    ['Interactive Dashboards', 'KPI hierarchies, drill-downs, narrative reporting.', [['Executive Data Stories', 'Turning metrics into clear actionable insights.', true]]],
  ]),
  makeSimpleSubject('DS601PC', 'Big Data Analytics', 3, 6, 'R22', 'JNTUH', 'Hadoop HDFS, MapReduce, Apache Spark, streaming pipelines, and NoSQL databases.', [
    ['Big Data & HDFS', '5Vs, block replication, NameNode/DataNode fault tolerance.', [['HDFS Architecture', 'Rack awareness, heartbeats, write/read pipelines.', true]]],
    ['MapReduce Paradigm', 'Map, shuffle, sort, reduce phases, combiners, partitioners.', [['MapReduce Patterns', 'Word count, joins, secondary sort, performance bottlenecks.', true]]],
    ['Apache Spark Core & SQL', 'RDDs, DataFrames, lazy evaluation, DAG scheduler, transformations.', [['Spark Optimization', 'Wide vs narrow dependencies, broadcast joins, caching.', true]]],
    ['Streaming & Kafka', 'Topics, partitions, consumer groups, windowing, watermarks.', [['Stream Processing', 'Exactly-once semantics, tumbling vs sliding windows.', true]]],
    ['NoSQL Databases', 'Key-value, document, column-family, graph stores, partitioning.', [['Choosing NoSQL Stores', 'Access-pattern modeling in Cassandra, MongoDB, Redis.', true]]],
  ]),
];

// Core ECE subjects
const ECE_CORE: RawSubjectDef[] = [
  makeSimpleSubject('EC301PC', 'Electronic Devices and Circuits', 3, 3, 'R22', 'JNTUH', 'P-N junction diodes, rectifiers, BJTs, JFETs, MOSFETs, and biasing circuits.', [
    ['P-N Junction Diode', 'V-I characteristics, diffusion/transition capacitance, Zener diode.', [['Diode Characteristics & Zener', 'Forward/reverse breakdown and Zener voltage regulation.', true]]],
    ['Rectifiers & Filters', 'Half-wave, full-wave, bridge rectifiers, ripple factor, C/LC filters.', [['Rectifier Efficiency & Ripple', 'PIV rating, form factor, and filter design equations.', true]]],
    ['Bipolar Junction Transistor (BJT)', 'CB, CE, CC configurations, alpha/beta relations, Early effect.', [['BJT CE Characteristics', 'Active, saturation, cutoff regions and input/output curves.', true]]],
    ['BJT Biasing & Stability', 'Fixed bias, voltage divider bias, stability factor S, thermal runaway.', [['Voltage Divider Bias', 'Q-point calculation and thermal stabilization methods.', true]]],
    ['FETs & MOSFETs', 'JFET, depletion/enhancement MOSFETs, pinch-off, transconductance.', [['MOSFET Operation', 'Ohmic vs saturation region and comparison with BJT.', true]]],
  ]),
  makeSimpleSubject('EC302PC', 'Signals and Systems', 3, 3, 'R22', 'JNTUH', 'Continuous/discrete signals, LTI systems, Fourier, Laplace, and Z-transforms.', [
    ['Signal Classification', 'Energy/power, even/odd, periodic, unit step, impulse, ramp.', [['LTI System Properties', 'Linearity, time-invariance, causality, BIBO stability.', true]]],
    ['Fourier Series & Transform', 'Dirichlet conditions, spectra, Parseval theorem, energy density.', [['Fourier Transform Properties', 'Time/frequency shifting, duality, convolution theorem.', true]]],
    ['Sampling Theorem', 'Nyquist rate, aliasing, reconstruction filter, band-pass sampling.', [['Nyquist-Shannon Theorem', 'Preventing aliasing and ideal low-pass reconstruction.', true]]],
    ['Laplace Transform & ROC', 'Unilateral/bilateral Laplace, pole-zero plots, system transfer function.', [['ROC & Stability', 'Relation between pole locations in s-plane and causality.', true]]],
    ['Z-Transform', 'ROC properties, inverse Z-transform via partial fractions, difference equations.', [['Discrete-Time Analysis', 'Unit circle stability criterion for LTI filters.', true]]],
  ]),
  makeSimpleSubject('EC303PC', 'Digital Logic Design', 3, 3, 'R22', 'JNTUH', 'Boolean algebra, K-maps, combinational/sequential circuits, flip-flops, counters, and FSMs.', [
    ['Number Systems & Boolean Algebra', 'Binary, hex, 1s/2s complement, De Morgan theorems, canonical SOP/POS.', [['Boolean Simplification', 'Standard forms and universal NAND/NOR gate realizations.', true]]],
    ['Minimization & K-Maps', '3/4/5 variable K-maps, don-t cares, Quine-McCluskey tabular method.', [['Karnaugh Map Reduction', 'Grouping prime implicants and essential prime implicants.', true]]],
    ['Combinational Circuits', 'Adders, subtractors, MUX, DEMUX, encoders, decoders, comparators.', [['MUX & Decoder Logic Design', 'Implementing arbitrary Boolean functions with multiplexers.', true]]],
    ['Flip-Flops & Counters', 'SR, JK, D, T flip-flops, excitation tables, ripple & synchronous counters.', [['Synchronous Counter Design', 'State tables, K-map flip-flop inputs, unused states.', true]]],
    ['FSMs & PLDs', 'Mealy vs Moore machines, state reduction, ROM, PLA, PAL.', [['Mealy vs Moore FSM', 'Sequence detector design and timing differences.', true]]],
  ]),
  makeSimpleSubject('EC401PC', 'Analog and Digital Communications', 3, 4, 'R22', 'JNTUH', 'AM, FM, PM, noise performance, PCM, ASK/FSK/PSK/QAM modulation.', [
    ['Amplitude Modulation', 'DSB-SC, SSB, VSB, envelope detection, superheterodyne receiver.', [['AM Power & Bandwidth', 'Modulation index, carrier efficiency, image frequency.', true]]],
    ['Angle Modulation', 'Narrowband/wideband FM, Carson rule, phase modulation, PLL demodulation.', [['FM Bandwidth & Noise', 'Pre-emphasis/de-emphasis and SNR improvement.', true]]],
    ['Pulse Modulation & PCM', 'PAM, PWM, PPM, quantization noise, companding (mu-law/A-law).', [['PCM Bit Rate & SQNR', 'Sampling, uniform/non-uniform quantization, DPCM.', true]]],
    ['Digital Passband Modulation', 'BPSK, QPSK, BFSK, ASK, constellation diagrams, BER.', [['Constellation & BER', 'Bandwidth efficiency and coherent detection.', true]]],
    ['Information Theory', 'Entropy, mutual information, Shannon capacity, Huffman coding.', [['Shannon-Hartley Capacity', 'Channel capacity trade-off between SNR and bandwidth.', true]]],
  ]),
  makeSimpleSubject('EC501PC', 'VLSI Design', 3, 5, 'R22', 'JNTUH', 'CMOS fabrication, stick diagrams, scaling, combinational/sequential CMOS logic, and FPGA flow.', [
    ['MOS Transistor Theory', 'NMOS/PMOS fabrication, CMOS inverter VTC, noise margins.', [['CMOS Inverter Analysis', 'Switching threshold, static/dynamic power dissipation.', true]]],
    ['Layout & Design Rules', 'Lambda-based rules, stick diagrams, Euler path layout.', [['Stick Diagrams', 'Minimizing diffusion breaks and area optimization.', true]]],
    ['Gate-Level Delay & Sizing', 'RC delay model, logical effort, Elmore delay, sizing.', [['Logical Effort', 'Multi-stage path delay minimization.', true]]],
    ['Subsystem Design', 'Shifters, carry look-ahead adders, SRAM/DRAM 6T cell.', [['6T SRAM Cell', 'Read stability, write ability, bit-line precharge.', true]]],
    ['Testing & FPGA Flow', 'Stuck-at faults, scan chains, ATPG, synthesis/place-and-route.', [['DFT & Scan Chains', 'Controllability, observability, BIST overview.', true]]],
  ]),
  makeSimpleSubject('EC601PC', 'Digital Signal Processing', 3, 6, 'R22', 'JNTUH', 'DFT, FFT, IIR/FIR filter design, DSP architectures, and multirate processing.', [
    ['DFT & Circular Convolution', 'DFT properties, linear vs circular convolution, zero padding.', [['DFT Matrix & Properties', 'Periodicity, symmetry, overlap-add/save block filtering.', true]]],
    ['Fast Fourier Transform', 'Radix-2 DIT and DIF FFT butterfly algorithms.', [['DIT-FFT Butterfly', 'Complexity reduction from O(N^2) to O(N log N).', true]]],
    ['IIR Filter Design', 'Butterworth, Chebyshev, impulse invariance, bilinear transform.', [['Bilinear Transformation', 'Frequency pre-warping and s-to-z stability mapping.', true]]],
    ['FIR Filter Design', 'Linear phase, Hamming/Hanning/Kaiser windows, frequency sampling.', [['Windowing Method', 'Gibbs phenomenon and transition width vs sidelobe trade-off.', true]]],
    ['Multirate & DSP Processors', 'Decimation, interpolation, polyphase structures, MAC units.', [['Polyphase Decomposition', 'Efficient sample-rate conversion architectures.', true]]],
  ]),
  makeSimpleSubject('EC701PC', 'Embedded Systems', 3, 7, 'R22', 'JNTUH', 'ARM Cortex-M, interrupts, timers, UART/SPI/I2C, RTOS scheduling, and low-power design.', [
    ['ARM Architecture & Memory', 'RISC pipeline, register banks, NVIC, memory-mapped peripherals.', [['Interrupt Latency & NVIC', 'Preemption, priority levels, volatile registers.', true]]],
    ['Serial Protocols', 'UART, SPI, I2C timing, pull-ups, arbitration, CAN bus.', [['SPI vs I2C vs UART', 'Pins, clock, duplex, multi-master comparison.', true]]],
    ['RTOS Concepts', 'Task states, Rate Monotonic, EDF, priority inversion, inheritance.', [['Priority Inversion & Mutex', 'Avoiding missed deadlines in real-time tasks.', true]]],
    ['Low Power & Watchdogs', 'Sleep modes, DMA transfers, brownout, watchdog timers.', [['Power Budgeting', 'Duty-cycling sensors and battery life estimation.', true]]],
    ['Firmware Testing', 'Hardware-in-the-loop, static analysis, bootloader OTA safety.', [['Safe OTA Updates', 'Dual-bank flash rollback and cryptographic signing.', true]]],
  ]),
  makeSimpleSubject('EC801PC', 'Wireless and IoT Networks', 3, 8, 'R22', 'JNTUH', 'Cellular 5G fundamentals, MIMO, MQTT/CoAP, LoRaWAN, and edge security.', [
    ['Wireless Channels', 'Path loss, shadowing, Rayleigh fading, OFDM basics.', [['OFDM & Multipath', 'Cyclic prefix preventing inter-symbol interference.', true]]],
    ['5G & MIMO', 'Massive MIMO, beamforming, network slicing, URLLC.', [['5G Service Categories', 'eMBB, mMTC, URLLC requirements and spectrum.', true]]],
    ['IoT Protocols', 'MQTT pub-sub, CoAP REST, BLE, Zigbee, LoRaWAN.', [['MQTT vs CoAP', 'QoS levels, broker overhead, battery suitability.', true]]],
    ['Edge Computing', 'Local inference, fog gateways, time-series aggregation.', [['Edge-Cloud Partitioning', 'Latency, bandwidth, and offline resilience.', true]]],
    ['IoT Security', 'Device attestation, mutual TLS, secure key storage.', [['Securing Edge Fleets', 'Preventing credential leaks and botnet takeover.', true]]],
  ]),
];

// Core EEE subjects
const EEE_CORE: RawSubjectDef[] = [
  makeSimpleSubject('EE301PC', 'Electrical Circuit Analysis', 3, 3, 'R22', 'JNTUH', 'Network topology, three-phase circuits, transient response, and two-port networks.', [
    ['Three-Phase Circuits', 'Balanced/unbalanced star-delta, two-wattmeter power measurement.', [['Two-Wattmeter Method', 'Power factor derivation for lagging and leading loads.', true]]],
    ['Transient Analysis', 'RL, RC, RLC step response using Laplace and time constants.', [['First & Second-Order Transients', 'Overdamped, critically damped, underdamped responses.', true]]],
    ['Two-Port Networks', 'Z, Y, ABCD, h-parameters, reciprocity, symmetry.', [['Parameter Conversions', 'Series, parallel, and cascade interconnections.', true]]],
    ['Network Synthesis', 'Hurwitz polynomials, positive real functions, Foster/Cauer forms.', [['LC/RC Synthesis', 'Realizing driving-point impedances cleanly.', true]]],
    ['Resonance & Coupled Circuits', 'Mutual inductance, dot convention, bandwidth, Q-factor.', [['Coupled Coils', 'Reflective impedance and tuning curves.', true]]],
  ]),
  makeSimpleSubject('EE302PC', 'Electrical Machines – I', 3, 3, 'R22', 'JNTUH', 'DC generators, DC motors, speed control, testing, and single-phase transformers.', [
    ['DC Generators', 'Construction, EMF equation, armature reaction, commutation, OCC.', [['Armature Reaction & Commutation', 'Cross/demagnetizing effects and interpoles.', true]]],
    ['DC Motors', 'Torque equation, back EMF, starters, Ward-Leonard speed control.', [['Speed-Torque Characteristics', 'Shunt, series, and compound motor applications.', true]]],
    ['Testing of DC Machines', 'Brake test, Swinburne test, Hopkinson regenerative test.', [['Efficiency Determination', 'No-load vs full-load loss separation.', true]]],
    ['Transformers', 'Phasor diagrams, equivalent circuit, OC/SC/Sumpner tests.', [['Transformer Efficiency', 'Maximum efficiency condition and voltage regulation.', true]]],
    ['Auto & Three-Phase Transformers', 'Vector groups, Scott connection, parallel operation.', [['Parallel Operation Conditions', 'Equal voltage ratio, polarity, and phase sequence.', true]]],
  ]),
  makeSimpleSubject('EE401PC', 'Control Systems', 3, 4, 'R22', 'JNTUH', 'Transfer functions, block diagrams, Routh-Hurwitz, root locus, Bode, Nyquist, and state-space.', [
    ['Modeling & Block Diagrams', 'Transfer function, Mason gain formula, signal flow graphs.', [['Mason Gain Formula', 'Forward paths, loops, and non-touching loop determinants.', true]]],
    ['Time Response & Routh Criterion', 'Step response specs, steady-state errors, Routh-Hurwitz stability.', [['Routh-Hurwitz Stability', 'Special zero-row cases and range of K for stability.', true]]],
    ['Root Locus', 'Angle/magnitude criteria, asymptotes, breakaway points, sketching.', [['Root Locus Sketching', 'Predicting closed-loop pole trajectories as gain varies.', true]]],
    ['Frequency Response', 'Bode plots, gain/phase margins, polar plots, Nyquist criterion.', [['Bode Plot & Stability Margins', 'Corner frequencies and minimum-phase stability.', true]]],
    ['State-Space & PID', 'Controllability, observability, PID tuning, lead-lag compensators.', [['Controllability & Observability', 'Kalman rank test and state transition matrix.', true]]],
  ]),
  makeSimpleSubject('EE501PC', 'Power Systems – I', 3, 5, 'R22', 'JNTUH', 'Generation, transmission line parameters, ABCD constants, corona, and cables.', [
    ['Generation Economics', 'Load curves, diversity factor, tariff structures, thermal/hydro/solar.', [['Load & Diversity Factors', 'Calculating cost per kWh and plant capacity.', true]]],
    ['Line Parameters', 'Inductance/capacitance of single/three-phase transposed lines, GMD/GMR.', [['Inductance & Capacitance', 'Bundled conductors and skin/proximity effects.', true]]],
    ['Line Performance', 'Short, medium (T/Pi), long transmission lines, Ferranti effect.', [['Ferranti Effect & ABCD', 'Voltage rise under no-load/light-load conditions.', true]]],
    ['Insulators & Corona', 'String efficiency, grading rings, disruptive critical voltage.', [['String Efficiency', 'Voltage distribution across suspension insulators.', true]]],
    ['Underground Cables', 'Grading, dielectric stress, capacitance, fault localization.', [['Cable Grading', 'Capacitance and intersheath stress equalization.', true]]],
  ]),
  makeSimpleSubject('EE601PC', 'Power Electronics', 3, 6, 'R22', 'JNTUH', 'SCRs, controlled rectifiers, DC-DC choppers, inverters, and PWM drives.', [
    ['Power Semiconductor Devices', 'SCR, MOSFET, IGBT, switching losses, snubbers, commutation.', [['IGBT vs MOSFET', 'Safe operating area and gate drive requirements.', true]]],
    ['Phase-Controlled Rectifiers', 'Single/three-phase half & full converters, freewheeling diodes.', [['Firing Angle & Ripple', 'Continuous vs discontinuous conduction modes.', true]]],
    ['DC-DC Choppers', 'Buck, boost, buck-boost converters, duty cycle, inductor sizing.', [['Buck & Boost Converters', 'Volt-second balance and ripple current equations.', true]]],
    ['Inverters', 'Half/full-bridge VSI, SPWM, harmonic reduction, CSI basics.', [['SPWM Modulation', 'Modulation index and THD minimization.', true]]],
    ['AC Regulators & Drives', 'Cycloconverters, V/f control of induction motors, regenerative braking.', [['V/f Motor Control', 'Constant flux operation below base speed.', true]]],
  ]),
  makeSimpleSubject('EE701PC', 'Power System Protection', 3, 7, 'R22', 'JNTUH', 'Circuit breakers, directional/distance relays, transformer protection, and grounding.', [
    ['Relays & Coordination', 'Overcurrent, directional, impedance, mho relays, CT/PT.', [['Distance Relay Zones', 'Time-graded protection for transmission lines.', true]]],
    ['Equipment Protection', 'Differential protection for transformers and alternators, Buchholz.', [['Merz-Price Differential', 'Slope bias and magnetizing inrush restraint.', true]]],
    ['Circuit Breakers', 'SF6, vacuum, oil breakers, restriking/recovery voltage, RRRV.', [['Arc Interruption', 'Zero-current crossing and resistance switching.', true]]],
    ['Overvoltages & Arresters', 'Lightning surges, traveling waves, surge arresters, BIL.', [['Insulation Coordination', 'Protective margins across substation equipment.', true]]],
    ['Digital & Smart Grid Protection', 'Numerical relays, PMUs, wide-area protection.', [['Synchrophasors', 'Fast islanding detection and grid stability.', true]]],
  ]),
  makeSimpleSubject('EE801PC', 'Renewable Energy and Smart Grids', 3, 8, 'R22', 'JNTUH', 'Solar PV, MPPT, wind turbines, battery storage, microgrids, and EV charging.', [
    ['Solar PV Systems', 'I-V curves, MPPT P&O algorithm, grid-tied inverters.', [['MPPT Algorithms', 'Maximizing PV harvest across irradiance changes.', true]]],
    ['Wind Energy Conversion', 'Betz limit, DFIG/PMSG generators, pitch control.', [['Wind Turbine Control', 'Power curve regions and grid compliance.', true]]],
    ['Energy Storage', 'Li-ion BMS, SOC/SOH estimation, hybrid storage.', [['BMS & Safety', 'Cell balancing and thermal management.', true]]],
    ['Microgrids', 'Islanding, droop control, peer-to-peer energy markets.', [['Droop Control', 'Sharing active/reactive power without fast comms.', true]]],
    ['EV Charging Infrastructure', 'Level 1/2/3 DC fast chargers, V2G, harmonic standards.', [['Vehicle-to-Grid', 'Peak shaving and bidirectional inverter safety.', true]]],
  ]),
];

// Core Mechanical subjects
const MECH_CORE: RawSubjectDef[] = [
  makeSimpleSubject('ME301PC', 'Mechanics of Solids', 3, 3, 'R22', 'JNTUH', 'Stress-strain, SFD/BMD, bending/shear stresses, torsion, principal stresses, and columns.', [
    ['Simple Stresses & Strains', 'Hooke law, elastic constants E, G, K, thermal stresses, composite bars.', [['Elastic Constants & Thermal Stress', 'Relations between E, G, K, Poisson ratio.', true]]],
    ['Shear Force & Bending Moment', 'SFD and BMD for cantilever, simply supported, overhanging beams.', [['SFD & BMD Diagrams', 'Point of contraflexure and maximum bending moment.', true]]],
    ['Bending & Shear Stresses', 'Flexural formula, section modulus, shear stress distribution.', [['Flexural Equation', 'Symmetric I, T, rectangular beam stress profiles.', true]]],
    ['Torsion & Principal Stresses', "Torsion formula, Mohr's circle, theories of elastic failure.", [["Mohr's Circle", 'Finding principal planes and maximum shear stress.', true]]],
    ['Thin Cylinders & Columns', 'Hoop/longitudinal stress, Euler buckling, Rankine formula.', [['Euler Buckling', 'Effective length for end fixity conditions.', true]]],
  ]),
  makeSimpleSubject('ME302PC', 'Thermodynamics', 3, 3, 'R22', 'JNTUH', 'First and second laws, entropy, pure substances, gas power cycles, and air mixtures.', [
    ['Basic Concepts & First Law', 'Zeroth law, work/heat, SFEE for nozzles, turbines, compressors.', [['Steady Flow Energy Equation', 'Control volume analysis of engineering devices.', true]]],
    ['Second Law & Entropy', 'Kelvin-Planck, Clausius statements, Carnot cycle, entropy principle.', [['Entropy & Availability', 'Clausius inequality, irreversibility, exergy.', true]]],
    ['Pure Substances', 'Phase diagrams, Mollier chart, steam tables, dryness fraction.', [['Steam Tables & Mollier', 'Determining enthalpy and entropy of wet/superheated steam.', true]]],
    ['Power Cycles', 'Otto, Diesel, Dual, Brayton, and Rankine cycle efficiencies.', [['Otto vs Diesel vs Rankine', 'Compression ratio and efficiency comparisons.', true]]],
    ['Mixtures & Psychrometry', 'Dalton law, specific/relative humidity, psychrometric chart.', [['Psychrometric Processes', 'Sensible heating, cooling, dehumidification.', true]]],
  ]),
  makeSimpleSubject('ME401PC', 'Fluid Mechanics and Hydraulic Machines', 3, 4, 'R22', 'JNTUH', 'Fluid statics, Bernoulli equation, pipe losses, boundary layers, turbines, and pumps.', [
    ['Fluid Statics & Kinematics', 'Manometry, buoyancy, continuity, velocity potential, stream function.', [['Stream & Potential Functions', 'Irrotational flow and flow net orthogonality.', true]]],
    ['Dynamics & Pipe Flow', 'Bernoulli, Venturimeter, Darcy-Weisbach, minor losses, Moody chart.', [['Bernoulli & Pipe Friction', 'Hydraulic gradient line and total energy line.', true]]],
    ['Boundary Layer & Drag', 'Displacement/momentum thickness, separation, lift and drag.', [['Boundary Layer Separation', 'Control methods on airfoils and bluff bodies.', true]]],
    ['Hydraulic Turbines', 'Pelton, Francis, Kaplan velocity triangles, specific speed, cavitation.', [['Pelton & Francis Efficiency', 'Draft tubes and runaway speed.', true]]],
    ['Centrifugal & Reciprocating Pumps', 'Manometric head, NPSH, air vessels, characteristic curves.', [['NPSH & Cavitation', 'Avoiding vapor bubble collapse in pumps.', true]]],
  ]),
  makeSimpleSubject('ME501PC', 'Heat Transfer', 3, 5, 'R22', 'JNTUH', 'Conduction, fins, transient heat, forced/free convection, radiation, and heat exchangers.', [
    ['Steady Conduction', 'Fourier law, composite walls, critical radius of insulation, fins.', [['Critical Thickness & Fins', 'Fin efficiency, effectiveness, insulated tip.', true]]],
    ['Transient Conduction', 'Lumped capacitance, Biot and Fourier numbers, Heisler charts.', [['Biot Number Criterion', 'When uniform temperature assumption holds.', true]]],
    ['Convection', 'Reynolds, Prandtl, Nusselt, Grashof numbers, correlations.', [['Forced vs Free Convection', 'External/internal flow Nusselt correlations.', true]]],
    ['Heat Exchangers', 'LMTD, NTU-effectiveness, fouling factor, parallel vs counterflow.', [['LMTD vs NTU Method', 'Sizing shell-and-tube heat exchangers.', true]]],
    ['Thermal Radiation', 'Stefan-Boltzmann, Kirchhoff, view factors, radiation shields.', [['Radiation Shields', 'Net exchange between gray diffuse surfaces.', true]]],
  ]),
  makeSimpleSubject('ME601PC', 'Design of Machine Elements', 3, 6, 'R22', 'JNTUH', 'Static/fatigue failure, shafts, keys, couplings, gears, bearings, and springs.', [
    ['Fatigue & Stress Concentration', 'S-N curve, endurance limit, Goodman, Soderberg, Gerber criteria.', [['Goodman vs Soderberg', 'Designing under fluctuating combined loads.', true]]],
    ['Shafts, Keys & Couplings', 'ASME code for shafts, flange couplings, spline shear.', [['Shaft Sizing', 'Combined bending and torsional loading.', true]]],
    ['Spur & Helical Gears', 'Lewis beam strength, Buckingham wear load, module selection.', [['Gear Design Checks', 'Preventing tooth breakage and pitting.', true]]],
    ['Rolling & Journal Bearings', 'L10 life, Stribeck curve, Petroff equation, Sommerfeld number.', [['Bearing Life L10', 'Dynamic load rating under radial/axial loads.', true]]],
    ['Springs & Fasteners', 'Wahl correction factor, coil stress, eccentrically loaded bolts.', [['Helical Springs', 'Deflection, stiffness, and buckling safety.', true]]],
  ]),
  makeSimpleSubject('ME701PC', 'CAD/CAM and Automation', 3, 7, 'R22', 'JNTUH', 'Geometric modeling, CNC programming, robotics, flexible manufacturing, and Industry 4.0.', [
    ['Geometric Modeling', 'Bezier, B-spline, NURBS, CSG, B-rep solid modeling.', [['B-Rep vs CSG', 'Parametric curves and feature-based CAD.', true]]],
    ['Finite Element Basics', '1D bar/truss stiffness matrices, boundary conditions, meshing.', [['FEA Workflow', 'Pre-processing, solving, convergence checks.', true]]],
    ['CNC & Part Programming', 'G-codes, M-codes, canned cycles, tool offsets, interpolation.', [['G-Code Fundamentals', 'Linear/circular interpolation and safety blocks.', true]]],
    ['Robotics & FMS', 'DH parameters, kinematics, actuators, automated guided vehicles.', [['Robot Kinematics', 'Workspace envelope and pick-and-place cycles.', true]]],
    ['Additive Mfg & Industry 4.0', 'FDM/SLA/SLM, digital twins, predictive maintenance.', [['Digital Twin Concepts', 'Connecting shop-floor sensors to CAD models.', true]]],
  ]),
  makeSimpleSubject('ME801PC', 'Operations Research & Supply Chain', 3, 8, 'R22', 'JNTUH', 'Linear programming, simplex, transportation, queuing theory, and lean inventory.', [
    ['Linear Programming', 'Graphical, Simplex, Big-M, duality, sensitivity analysis.', [['Simplex Method', 'Optimal tableau checks and shadow prices.', true]]],
    ['Transportation & Assignment', 'VAM, MODI optimality, Hungarian method.', [['Hungarian Algorithm', 'Minimum-cost worker-task assignment.', true]]],
    ['PERT / CPM', 'Critical path, slack/float, crashing, probability of completion.', [['Critical Path Calculation', 'Forward/backward pass and variance.', true]]],
    ['Queuing & Simulation', 'M/M/1 queue metrics, Monte Carlo simulation.', [['M/M/1 Queue Metrics', 'Arrival/service rate, Lq, Wq formulas.', true]]],
    ['Inventory & Lean Mfg', 'EOQ, safety stock, JIT, Kaizen, Six Sigma DMAIC.', [['EOQ Model', 'Balancing ordering and holding costs.', true]]],
  ]),
];

// Core Civil subjects
const CIVIL_CORE: RawSubjectDef[] = [
  makeSimpleSubject('CE301PC', 'Strength of Materials – I', 3, 3, 'R22', 'JNTUH', 'Axial stresses, SFD/BMD, bending, shear, deflection of beams, and strain energy.', [
    ['Axial Stress & Strain', 'Bars of varying sections, compound bars, temperature stresses.', [['Elastic Moduli Relations', 'Calculating deformation in stepped rods.', true]]],
    ['Shear Force & Bending Moment', 'Cantilever, simply supported, UDL/UVL beam diagrams.', [['SFD/BMD Rules', 'Load-shear-moment differential relationships.', true]]],
    ['Bending & Shear Stresses', 'Section modulus, flitched beams, shear flow distribution.', [['Shear Distribution', 'Rectangular, circular, and I-section profiles.', true]]],
    ['Beam Deflection', 'Double integration, Macaulay method, moment-area, conjugate beam.', [["Macaulay's Method", 'Slope and deflection under discontinuous loads.', true]]],
    ['Strain Energy', 'Impact loading, Castigliano first theorem, resilience.', [['Strain Energy Theorems', 'Finding deflection of beams and trusses.', true]]],
  ]),
  makeSimpleSubject('CE302PC', 'Surveying and Geomatics', 3, 3, 'R22', 'JNTUH', 'Compass, leveling, theodolite, curves, total station, GPS, and GIS basics.', [
    ['Chain, Compass & Leveling', 'Local attraction, rise-fall vs HI leveling, contour lines.', [['Differential Leveling', 'Arithmetic checks and benchmark closure.', true]]],
    ['Theodolite & Traversing', 'Tacheometry, Bowditch rule, closing error adjustment.', [['Traverse Adjustment', 'Latitudes, departures, and balancing.', true]]],
    ['Curves', 'Simple circular, transition, and vertical curves setting out.', [['Curve Elements', 'Tangent length, apex distance, deflection angles.', true]]],
    ['Total Station & GNSS', 'Electronic distance measurement, RTK GPS accuracy, errors.', [['DGPS & RTK', 'Eliminating atmospheric and clock biases.', true]]],
    ['Remote Sensing & GIS', 'Spectral signatures, raster/vector layers, DEMs.', [['GIS Overlay Analysis', 'Watershed and urban land-use mapping.', true]]],
  ]),
  makeSimpleSubject('CE401PC', 'Structural Analysis', 3, 4, 'R22', 'JNTUH', 'Indeterminate beams, slope-deflection, moment distribution, arches, and influence lines.', [
    ['Arches & Cables', 'Three-hinged/two-hinged parabolic arches, Eddy theorem.', [['Arch Thrust & Moment', 'Normal thrust and radial shear expressions.', true]]],
    ['Influence Line Diagrams', 'ILD for rolling loads, absolute max bending moment.', [['ILD for Beams & Trusses', 'Muller-Breslau principle applications.', true]]],
    ['Slope-Deflection Method', 'Fixed-end moments, joint rotation, sway frames.', [['Sway & Non-Sway Frames', 'Solving continuous beams systematically.', true]]],
    ['Moment Distribution', 'Hardy Cross carry-over, distribution factors, symmetry.', [['Hardy Cross Method', 'Tabulating iterations for multi-span beams.', true]]],
    ['Matrix Stiffness Method', 'Local/global stiffness, assembly, nodal displacements.', [['Stiffness Matrix Assembly', 'Element transformation matrices.', true]]],
  ]),
  makeSimpleSubject('CE501PC', 'Geotechnical Engineering', 3, 5, 'R22', 'JNTUH', 'Soil index properties, permeability, seepage, consolidation, shear strength, and foundations.', [
    ['Soil Index & Classification', 'Three-phase diagram, Atterberg limits, USCS classification.', [['Phase Relationships', 'Void ratio, porosity, saturation, dry density.', true]]],
    ['Permeability & Seepage', 'Darcy law, constant/falling head, flow nets, quick sand.', [['Flow Nets & Uplift', 'Seepage discharge and exit gradient check.', true]]],
    ['Compaction & Consolidation', 'Proctor test, Terzaghi 1D consolidation, settlement time.', [['Consolidation Settlement', 'Compression index Cc and time factor Tv.', true]]],
    ['Shear Strength', 'Mohr-Coulomb theory, direct shear, triaxial CU/CD/UU tests.', [['Mohr-Coulomb Parameters', 'Cohesion c and friction angle phi determination.', true]]],
    ['Bearing Capacity & Piles', 'Terzaghi bearing capacity, SPT, pile group efficiency.', [['Foundation Sizing', 'Allowable settlement vs shear failure.', true]]],
  ]),
  makeSimpleSubject('CE601PC', 'Reinforced Concrete Design', 3, 6, 'R22', 'JNTUH', 'Limit state method (IS 456), singly/doubly reinforced beams, slabs, columns, and footings.', [
    ['Limit State Design Philosophy', 'IS 456 partial safety factors, stress block parameters.', [['Singly Reinforced Beams', 'Balanced, under-reinforced, and over-reinforced sections.', true]]],
    ['Doubly Reinforced & Shear', 'T-beams, diagonal tension, stirrup spacing, bond length.', [['Shear & Development Length', 'Critical sections and anchorage checks.', true]]],
    ['One-Way & Two-Way Slabs', 'Span-depth ratio, torsional reinforcement, serviceability.', [['Two-Way Slab Moments', 'IS 456 coefficient tables and detailing.', true]]],
    ['RC Columns', 'Short/slender, uniaxial/biaxial bending, interaction charts.', [['Column Design', 'Minimum eccentricity and tie spacing.', true]]],
    ['Isolated Footings', 'One-way shear, two-way punching shear, bending checks.', [['Footing Thickness Check', 'Punching shear at d/2 from column face.', true]]],
  ]),
  makeSimpleSubject('CE701PC', 'Environmental & Transportation Engineering', 3, 7, 'R22', 'JNTUH', 'Water/wastewater treatment, air quality, highway geometric design, and pavement engineering.', [
    ['Water Supply Treatment', 'Coagulation, flocculation, rapid sand filter, disinfection.', [['Treatment Plant Flow', 'Designing sedimentation tanks and detention times.', true]]],
    ['Wastewater Engineering', 'BOD/COD kinetics, activated sludge, trickling filter.', [['Activated Sludge Process', 'F/M ratio, SRT, and sludge volume index.', true]]],
    ['Highway Geometric Design', 'SSD, OSD, superelevation, widening, horizontal/vertical curves.', [['Stopping Sight Distance', 'Reaction time and braking efficiency.', true]]],
    ['Pavement Design', 'Flexible vs rigid, CBR method, Westergaard stresses, Bitumen tests.', [['CBR Pavement Thickness', 'Traffic MSA and layer modulus design.', true]]],
    ['Traffic & Solid Waste', 'LOS, Webster signal timing, municipal landfill design.', [['Webster Optimal Cycle', 'Saturation flow and phase splits.', true]]],
  ]),
  makeSimpleSubject('CE801PC', 'Construction Management & BIM', 3, 8, 'R22', 'JNTUH', 'Estimation, tendering, contracts, BIM coordination, safety, and sustainable construction.', [
    ['Quantity Estimation', 'Centre-line/long-wall short-wall, BBS bar bending schedule.', [['Rate Analysis', 'Earthwork, PCC, RCC, and brickwork take-off.', true]]],
    ['Contracts & Tendering', 'Lump-sum, item-rate, BOT/PPP, FIDIC basics, arbitration.', [['Tender Lifecycle', 'EMD, liquidated damages, defect liability.', true]]],
    ['Scheduling & Cost Control', 'CPM/PERT, resource leveling, Earned Value Management.', [['EVM Metrics', 'CPI, SPI, EAC variance tracking.', true]]],
    ['BIM & Digital Delivery', 'LOD 100–500, clash detection, 4D/5D scheduling.', [['Clash Detection', 'Multi-disciplinary MEP/Structural coordination.', true]]],
    ['Green Building & Safety', 'LEED/IGBC ratings, embodied carbon, OSHA site safety.', [['Sustainable Materials', 'Fly ash/GGBS blended concrete advantages.', true]]],
  ]),
];

// ---------------------------------------------------------------------------
// Osmania University Degree CBCS Syllabi (3 Years · 6 Semesters)
// ---------------------------------------------------------------------------
const DEGREE_BSC_CS: RawSubjectDef[] = [
  makeSimpleSubject('CS101T', 'Programming in C', 4, 1, 'CBCS', 'Osmania University', 'Computer fundamentals, C syntax, arrays, strings, functions, pointers, structures, and files.', [
    ['Fundamentals & Basics of C', 'Algorithms, flowcharts, tokens, data types, operators, I/O.', [['Algorithms, Operators & Types', 'Compilation steps, precedence, type conversion.', true]]],
    ['Control Statements, Arrays & Strings', 'if-else, switch, loops, 1D/2D arrays, string handling functions.', [['Loops, Arrays & String Library', 'Matrix operations and null-terminated strings.', true]]],
    ['Functions & Pointers', 'Recursion, storage classes, pointer arithmetic, dynamic memory.', [['Call by Value/Reference & Pointers', 'malloc/calloc/free and function arguments.', true]]],
    ['Structures, Unions & Files', 'Structures, unions, typedef, text and binary file handling.', [['Structures & File Operations', 'fread/fwrite/fprintf/fscanf and struct memory layout.', true]]],
  ]),
  makeSimpleSubject('CS201T', 'Programming in C++', 4, 2, 'CBCS', 'Osmania University', 'Object-oriented programming with C++ classes, inheritance, polymorphism, templates, and exceptions.', [
    ['OOP Concepts & Classes', 'Encapsulation, constructors, destructors, friend functions.', [['Constructors & Encapsulation', 'Copy constructor, static members, inline functions.', true]]],
    ['Operator Overloading & Inheritance', 'Unary/binary overloading, single/multiple/multilevel inheritance.', [['Virtual Base Classes', 'Solving diamond ambiguity in inheritance.', true]]],
    ['Polymorphism & Virtual Functions', 'Pure virtual functions, abstract classes, runtime binding.', [['Dynamic Dispatch & VTable', 'Late vs early binding with examples.', true]]],
    ['Templates, Exceptions & Streams', 'Function/class templates, try-catch-throw, STL basics.', [['Generic Programming & Exceptions', 'Exception unwinding and stream manipulators.', true]]],
  ]),
  makeSimpleSubject('CS301T', 'Data Structures using C++', 4, 3, 'CBCS', 'Osmania University', 'Linked lists, stacks, queues, trees, graphs, sorting, and searching in C++.', [
    ['Complexity & Linear Lists', 'Asymptotic notation, singly/doubly/circular linked lists.', [['Linked List Operations', 'Insertion, deletion, traversal pointers.', true]]],
    ['Stacks & Queues', 'Expression conversion, recursion stack, circular queues.', [['Infix to Postfix Evaluation', 'Stack-based algorithm traces.', true]]],
    ['Trees & Heaps', 'Binary trees, BST, AVL rotations, heap sort.', [['BST & AVL Rotations', 'LL, RR, LR, RL balancing rules.', true]]],
    ['Graphs & Sorting', 'BFS, DFS, shortest paths, quick/merge/radix sort.', [['Graph Traversals & Sorting', 'Time/space comparison across sorting methods.', true]]],
  ]),
  makeSimpleSubject('CS401T', 'Database Management Systems', 4, 4, 'CBCS', 'Osmania University', 'Relational model, ER diagrams, SQL, normalization, transactions, and PL/SQL.', [
    ['DBMS Architecture & ER Model', 'Data independence, schemas, ER entities, relationships.', [['ER to Relational Mapping', 'Weak entities and cardinality constraints.', true]]],
    ['Relational Algebra & SQL', 'Selection, projection, joins, DDL/DML, views, aggregates.', [['SQL Queries & Subqueries', 'Joins, GROUP BY, HAVING, nested queries.', true]]],
    ['Normalization', 'Functional dependencies, 1NF, 2NF, 3NF, BCNF decomposition.', [['Normal Forms', 'Eliminating insertion, update, deletion anomalies.', true]]],
    ['Transactions & PL/SQL', 'ACID, locking, recovery, cursors, triggers, procedures.', [['PL/SQL Cursors & Triggers', 'Exception blocks and transaction durability.', true]]],
  ]),
  makeSimpleSubject('CS501T', 'Programming in Java', 4, 5, 'CBCS', 'Osmania University', 'Core Java, OOP, packages, exception handling, multithreading, and Swing GUI.', [
    ['Java Language Foundations', 'Bytecode, JVM, classes, constructors, inheritance.', [['JVM & OOP Basics', 'Method overriding and super keyword.', true]]],
    ['Packages & Interfaces', 'Access protection, interfaces, abstract classes, strings.', [['Interfaces & String Handling', 'String vs StringBuilder vs StringBuffer.', true]]],
    ['Exceptions & Multithreading', 'Checked/unchecked, custom exceptions, synchronization.', [['Thread Lifecycle & Sync', 'Deadlock prevention and inter-thread communication.', true]]],
    ['Collections, Streams & GUI', 'ArrayList, HashMap, file streams, Swing events.', [['Collections & Event Handling', 'Delegation event model and map internals.', true]]],
  ]),
  makeSimpleSubject('CS601T', 'Web Technologies', 4, 6, 'CBCS', 'Osmania University', 'HTML5, CSS3, JavaScript, XML, PHP, and MySQL dynamic web development.', [
    ['HTML5 & CSS3', 'Tables, forms, semantic tags, layouts, responsive styling.', [['Semantic Forms & CSS', 'Validation attributes and box model.', true]]],
    ['JavaScript & DOM', 'Events, DOM manipulation, form validation, JSON.', [['Client-Side Validation', 'Async fetch and dynamic DOM updates.', true]]],
    ['XML & AJAX', 'DTD, XML Schema, XSLT, asynchronous requests.', [['XML vs JSON', 'Structured data interchange.', true]]],
    ['PHP & MySQL Integration', 'Sessions, cookies, prepared statements, CRUD web apps.', [['Prepared Statements & Auth', 'Preventing SQL injection in PHP apps.', true]]],
  ]),
];

const DEGREE_BSC_MATH: RawSubjectDef[] = [
  makeSimpleSubject('MT101T', 'Differential and Integral Calculus', 4, 1, 'CBCS', 'Osmania University', 'Limits, successive differentiation, mean value theorems, curvature, and volumes of revolution.', [
    ['Limit, Continuity & Differentiation', 'Leibnitz theorem, successive derivatives, concavity.', [['Leibnitz Theorem', 'nth derivative of products.', true]]],
    ['Mean Value Theorems', "Rolle's, Lagrange's, Cauchy's theorems, Taylor/Maclaurin series.", [['Taylor Series & Indeterminate Forms', "L'Hopital rule applications.", true]]],
    ['Curvature & Evolutes', 'Radius/centre of curvature, evolutes, involutes, envelopes.', [['Radius of Curvature', 'Cartesian, parametric, polar formulas.', true]]],
    ['Lengths, Volumes & Surfaces', 'Rectification, revolution solids, Pappus theorems.', [['Volumes of Revolution', 'Disk and washer integration methods.', true]]],
  ]),
  makeSimpleSubject('MT201T', 'Differential Equations', 4, 2, 'CBCS', 'Osmania University', 'First-order exact/linear ODEs, higher-order equations, and partial differential equations.', [
    ['First-Order ODEs', 'Exact, integrating factors, Bernoulli, orthogonal trajectories.', [['Integrating Factors', 'Solving non-exact differential equations.', true]]],
    ['Higher-Order Linear ODEs', 'Constant coefficients, variation of parameters, Cauchy-Euler.', [['Particular Integrals', 'Exponential and trigonometric forcing terms.', true]]],
    ['First-Order PDEs', 'Lagrange linear PDE, Charpit method, classification.', [['Lagrange Multipliers PDE', 'Subsidiary equations Pp+Qq=R.', true]]],
    ['Applications', 'Radioactive decay, LCR circuits, harmonic motion.', [['Physical Modeling', 'Setting up boundary value problems.', true]]],
  ]),
  makeSimpleSubject('MT301T', 'Real Analysis', 4, 3, 'CBCS', 'Osmania University', 'Real number completeness, sequences, infinite series, continuity, and Riemann integration.', [
    ['Sequences', 'Bounded, monotonic, Cauchy sequences, Bolzano-Weierstrass.', [['Convergence Tests', 'Squeeze theorem and limit superior/inferior.', true]]],
    ['Infinite Series', 'Comparison, ratio, root, Leibnitz alternating series tests.', [['Absolute vs Conditional', 'Convergence testing techniques.', true]]],
    ['Continuity & Differentiability', 'Uniform continuity, Heine-Cantor, Darboux theorem.', [['Uniform Continuity', 'Difference from pointwise continuity.', true]]],
    ['Riemann Integration', 'Upper/lower sums, integrability criterion, fundamental theorem.', [['Fundamental Theorem of Calculus', 'Mean value theorem for integrals.', true]]],
  ]),
  makeSimpleSubject('MT401T', 'Algebra (Groups & Rings)', 4, 4, 'CBCS', 'Osmania University', 'Groups, subgroups, cosets, Lagrange theorem, homomorphisms, rings, and fields.', [
    ['Groups & Subgroups', 'Permutations, cyclic groups, subgroup tests.', [['Cyclic & Symmetric Groups', 'Order of elements and generators.', true]]],
    ['Cosets & Normal Subgroups', 'Lagrange theorem, quotient groups, Cayley theorem.', [['Lagrange & Quotient Groups', 'Index and normality tests.', true]]],
    ['Homomorphisms', 'Kernel, image, first/second/third isomorphism theorems.', [['Isomorphism Theorems', 'Classifying group homomorphisms.', true]]],
    ['Rings, Integral Domains & Fields', 'Ideals, prime/maximal ideals, Euclidean domains.', [['Rings & Fields', 'Quotient rings R/M is a field.', true]]],
  ]),
  makeSimpleSubject('MT501T', 'Linear Algebra', 4, 5, 'CBCS', 'Osmania University', 'Vector spaces, linear transformations, rank-nullity, eigenvalues, and inner product spaces.', [
    ['Vector Spaces & Basis', 'Subspaces, linear independence, dimension, span.', [['Basis & Dimension', 'Steinitz exchange lemma.', true]]],
    ['Linear Transformations', 'Kernel, range, rank-nullity theorem, matrix representation.', [['Rank-Nullity Theorem', 'Change of basis matrices.', true]]],
    ['Eigenvalues & Diagonalization', 'Characteristic polynomial, minimal polynomial, similarity.', [['Diagonalizability', 'Conditions and spectral decomposition.', true]]],
    ['Inner Product Spaces', 'Cauchy-Schwarz, Gram-Schmidt orthonormalization.', [['Gram-Schmidt Process', 'Constructing orthonormal bases.', true]]],
  ]),
  makeSimpleSubject('MT601T', 'Numerical Analysis', 4, 6, 'CBCS', 'Osmania University', 'Root finding, interpolation, numerical differentiation/integration, and ODE solvers.', [
    ['Nonlinear Equations', 'Bisection, Regula-Falsi, Newton-Raphson convergence.', [['Newton-Raphson Method', 'Quadratic convergence and pitfalls.', true]]],
    ['Interpolation', 'Lagrange, Newton forward/backward/divided differences.', [['Interpolation Polynomials', 'Estimating intermediate values.', true]]],
    ['Numerical Integration', 'Trapezoidal, Simpson 1/3 and 3/8 rules, error bounds.', [["Simpson's Rules", 'Composite quadrature accuracy.', true]]],
    ['Numerical ODEs', 'Euler, modified Euler, Runge-Kutta 4th order.', [['Runge-Kutta 4th Order', 'Step-by-step IVP numerical integration.', true]]],
  ]),
];

const DEGREE_BSC_PHY: RawSubjectDef[] = [
  makeSimpleSubject('PH101T', 'Mechanics and Oscillations', 4, 1, 'CBCS', 'Osmania University', 'Vector analysis, rigid bodies, central forces, relativity, and harmonic oscillations.', [
    ['Vector Mechanics & Rigid Bodies', 'Gradient/curl, moment of inertia, angular momentum.', [['Moment of Inertia Theorems', 'Parallel and perpendicular axis theorems.', true]]],
    ['Central Forces', 'Kepler laws, effective potential, orbital stability.', [['Kepler Planetary Laws', 'Derivation from inverse-square force.', true]]],
    ['Special Relativity', 'Lorentz transforms, time dilation, length contraction, E=mc^2.', [['Lorentz Transformations', 'Michelson-Morley experiment and consequences.', true]]],
    ['Oscillations', 'SHM, damped/forced oscillators, resonance, Q-factor.', [['Damped & Forced SHM', 'Sharpness of resonance curve.', true]]],
  ]),
  makeSimpleSubject('PH201T', 'Thermal Physics', 4, 2, 'CBCS', 'Osmania University', 'Kinetic theory, Maxwell-Boltzmann, thermodynamics laws, entropy, and radiation.', [
    ['Kinetic Theory', 'Maxwell velocity distribution, mean free path, transport.', [['Transport Phenomena', 'Viscosity, conduction, diffusion.', true]]],
    ['Laws of Thermodynamics', 'Carnot engine, entropy changes, Clausius-Clapeyron.', [['Carnot & Entropy', 'T-S diagrams and reversibility.', true]]],
    ['Thermodynamic Potentials', 'Maxwell relations, Joule-Thomson cooling, liquefaction.', [['Maxwell Relations', 'Derivation from U, H, F, G potentials.', true]]],
    ['Statistical Mechanics & Radiation', 'Planck law, Wien, Stefan-Boltzmann, Bose-Einstein/Fermi-Dirac.', [['Blackbody Radiation', 'Ultraviolet catastrophe to Planck hypothesis.', true]]],
  ]),
  makeSimpleSubject('PH301T', 'Electromagnetic Theory', 4, 3, 'CBCS', 'Osmania University', 'Electrostatics, magnetostatics, Maxwell equations, EM waves, and Poynting vector.', [
    ['Electrostatics', 'Gauss law, electric potential, dielectrics, capacitance.', [['Gauss Law Applications', 'Spherical/cylindrical symmetry fields.', true]]],
    ['Magnetostatics', 'Biot-Savart, Ampere law, magnetic vector potential.', [['Ampere Circuital Law', 'Solenoids, toroids, hysteresis.', true]]],
    ['Electrodynamics', 'Faraday induction, displacement current, Maxwell equations.', [['Maxwell Four Equations', 'Integral and differential forms.', true]]],
    ['EM Waves', 'Wave equation, skin depth, Poynting theorem, polarization.', [['Poynting Vector', 'Energy flux density in free space.', true]]],
  ]),
  makeSimpleSubject('PH401T', 'Waves and Optics', 4, 4, 'CBCS', 'Osmania University', 'Interference, diffraction, polarization, lasers, and optical fibers.', [
    ['Interference', 'Newton rings, Michelson interferometer, thin films.', [['Newton Rings & Thin Films', 'Determining wavelength and refractive index.', true]]],
    ['Diffraction', 'Fraunhofer slit, grating, resolving power, Rayleigh criterion.', [['Diffraction Grating', 'Condition for principal maxima and dispersion.', true]]],
    ['Polarization', 'Nicol prism, quarter/half-wave plates, Brewster law.', [['Double Refraction', 'Ordinary and extraordinary rays.', true]]],
    ['Lasers & Fiber Optics', 'Population inversion, Ruby/He-Ne, numerical aperture.', [['Laser Action', 'Spontaneous vs stimulated emission.', true]]],
  ]),
  makeSimpleSubject('PH501T', 'Modern Physics & Quantum Mechanics', 4, 5, 'CBCS', 'Osmania University', 'Atomic spectra, nuclear physics, Schrodinger equation, and tunneling.', [
    ['Wave-Particle Duality', 'Photoelectric, Compton effect, de Broglie, uncertainty.', [['Compton Scattering', 'Wavelength shift derivation.', true]]],
    ['Schrodinger Equation', 'Operators, eigenvalues, 1D box, harmonic oscillator.', [['Particle in a Box', 'Quantized energy levels and wavefunctions.', true]]],
    ['Atomic & Molecular Spectra', 'Vector atom model, Zeeman effect, Raman spectra.', [['Zeeman & Raman Effect', 'Spectral splitting and molecular vibrations.', true]]],
    ['Nuclear Physics', 'Liquid drop model, binding energy, fission, fusion, detectors.', [['Binding Energy Curve', 'Stability and nuclear energy release.', true]]],
  ]),
  makeSimpleSubject('PH601T', 'Solid State Physics & Electronics', 4, 6, 'CBCS', 'Osmania University', 'Crystal structure, X-ray diffraction, band theory, semiconductors, and operational amplifiers.', [
    ['Crystallography', 'Bravais lattices, Miller indices, Bragg law.', [['Bragg Diffraction Law', 'Crystal spacing determination.', true]]],
    ['Band Theory & Semiconductors', 'Bloch theorem, Kronig-Penney, effective mass, Hall effect.', [['Energy Bands', 'Conductor, semiconductor, insulator gap comparison.', true]]],
    ['Diodes, BJTs & Op-Amps', 'Rectifiers, CE amplifiers, inverting/non-inverting op-amp.', [['Op-Amp Applications', 'Summing, integrator, differentiator circuits.', true]]],
    ['Digital Electronics', 'Boolean logic, flip-flops, counters, registers.', [['Logic Gates & Flip-Flops', 'Combinational and sequential basics.', true]]],
  ]),
];

const DEGREE_BSC_CHEM: RawSubjectDef[] = [
  makeSimpleSubject('CH101T', 'Inorganic & Organic Chemistry – I', 4, 1, 'CBCS', 'Osmania University', 'Atomic structure, chemical bonding, s/p-block elements, alkanes, and stereochemistry.', [
    ['Chemical Bonding', 'VSEPR, hybridization, MOT for homonuclear/heteronuclear.', [['Molecular Orbital Theory', 'Bond order and magnetic behaviour.', true]]],
    ['s & p-Block Elements', 'Diagonal relationship, boranes, interhalogens, silicates.', [['Periodic Trends', 'Ionization energy and inert pair effect.', true]]],
    ['Alkanes & Alkenes', 'Free radical halogenation, Markovnikov, peroxide effect.', [['Addition Mechanisms', 'Carbocation stability and rearrangements.', true]]],
    ['Stereochemistry', 'Optical/geometric isomerism, R/S and E/Z nomenclature.', [['Chirality & R/S Rules', 'Enantiomers, diastereomers, meso forms.', true]]],
  ]),
  makeSimpleSubject('CH201T', 'Physical & Organic Chemistry – II', 4, 2, 'CBCS', 'Osmania University', 'Gaseous/liquid states, thermodynamics, aromaticity, and alkyl halides.', [
    ['Gaseous & Liquid States', 'van der Waals, critical constants, viscosity, surface tension.', [['van der Waals Equation', 'Real gas deviations and liquefaction.', true]]],
    ['Thermodynamics Basics', 'First/second law, enthalpy, Hess law, entropy.', [['Thermochemistry', 'Kirchhoff equation and spontaneity.', true]]],
    ['Aromaticity & Substitution', 'Huckel 4n+2 rule, nitration, Friedel-Crafts.', [['Electrophilic Aromatic Sub.', 'Activating/deactivating substituents.', true]]],
    ['Alkyl Halides', 'SN1 vs SN2, E1 vs E2 elimination mechanisms.', [['SN1 vs SN2', 'Substrate, nucleophile, solvent effects.', true]]],
  ]),
  makeSimpleSubject('CH301T', 'Coordination & Electrochemistry', 4, 3, 'CBCS', 'Osmania University', 'Coordination complexes, CFT, conductance, galvanic cells, and carbonyls.', [
    ['Coordination Chemistry', 'Werner theory, VBT, CFT octahedral/tetrahedral splitting.', [['Crystal Field Splitting', 'CFSE, high-spin vs low-spin complexes.', true]]],
    ['Electrochemistry', 'Kohlrausch law, Debye-Huckel, Nernst equation, pH.', [['Conductometric Titrations', 'EMF and reference electrodes.', true]]],
    ['Alcohols, Phenols & Carbonyls', 'Aldol, Cannizzaro, Perkin, Wittig reactions.', [['Named Carbonyl Reactions', 'Mechanisms and synthetic uses.', true]]],
    ['Phase Rule', 'Gibbs phase rule, water, lead-silver eutectic systems.', [['Phase Diagrams', 'Degrees of freedom and eutectic point.', true]]],
  ]),
  makeSimpleSubject('CH401T', 'Spectroscopy & Bioinorganic', 4, 4, 'CBCS', 'Osmania University', 'UV-Vis, IR, NMR spectroscopy, amines, amino acids, and metalloproteins.', [
    ['UV-Vis & IR Spectroscopy', 'Woodward-Fieser rules, functional group frequencies.', [['IR Functional Groups', 'Stretching frequencies for carbonyl/OH/NH.', true]]],
    ['NMR Spectroscopy', 'Chemical shift, spin-spin splitting, structure elucidation.', [['1H NMR Interpretation', 'Integration and J-coupling patterns.', true]]],
    ['Nitrogen Compounds & Biomolecules', 'Diazonium salts, peptide bonds, carbohydrates.', [['Amino Acids & Proteins', 'Zwitterion, isoelectric point, peptide linkage.', true]]],
    ['Bioinorganic Chemistry', 'Hemoglobin, myoglobin, chlorophyll, Na/K pump.', [['Metalloporphyrins', 'Oxygen transport cooperativity.', true]]],
  ]),
  makeSimpleSubject('CH501T', 'Chemical Kinetics & Catalysis', 4, 5, 'CBCS', 'Osmania University', 'Reaction orders, Arrhenius equation, adsorption, photochemistry, and green synthesis.', [
    ['Chemical Kinetics', 'Zero, first, second-order rate laws, collision theory.', [['Order Determination', 'Half-life and Arrhenius activation energy.', true]]],
    ['Surface Chemistry & Catalysis', 'Langmuir/Freundlich isotherms, enzyme Michaelis-Menten.', [['Adsorption Isotherms', 'Physisorption vs chemisorption.', true]]],
    ['Photochemistry', 'Jablonski diagram, quantum yield, fluorescence.', [['Jablonski Diagram', 'Internal conversion vs intersystem crossing.', true]]],
    ['Green Chemistry', 'Atom economy, catalysis, ionic liquids, microwave synthesis.', [['12 Principles', 'Sustainable process metrics.', true]]],
  ]),
  makeSimpleSubject('CH601T', 'Analytical & Polymer Chemistry', 4, 6, 'CBCS', 'Osmania University', 'Chromatography, gravimetry, polymers, pharmaceuticals, and nanomaterials.', [
    ['Chromatography', 'TLC, column, HPLC, GC separation principles.', [['HPLC & GC Principles', 'Retention time and detector selection.', true]]],
    ['Polymers', 'Molecular weight averages, addition/condensation, conducting.', [['Polymer Synthesis', 'Thermoplastics vs thermosets.', true]]],
    ['Medicinal Chemistry', 'Drug targets, analgesics, antibiotics, SAR basics.', [['SAR Fundamentals', 'Lead optimization and bioavailability.', true]]],
    ['Nanomaterials', 'Sol-gel synthesis, characterization (SEM/TEM/XRD).', [['Nanoscale Properties', 'Quantum confinement and surface-to-volume.', true]]],
  ]),
];

const DEGREE_BCOM_GEN: RawSubjectDef[] = [
  makeSimpleSubject('BC101T', 'Financial Accounting – I', 4, 1, 'CBCS', 'Osmania University', 'Accounting process, BRS, rectification of errors, depreciation, and final accounts of sole trader.', [
    ['Accounting Process', 'Principles, journal, ledger, subsidiary books, cash book.', [['Accounting Concepts & Books', 'Double-entry system, petty cash, trial balance.', true]]],
    ['Bank Reconciliation Statement', 'Causes of difference between cash book and pass book.', [['BRS Preparation', 'Timing differences, overdraft adjustments.', true]]],
    ['Rectification of Errors', 'Errors of omission, commission, principle, suspense account.', [['Error Rectification', 'Before and after trial balance corrections.', true]]],
    ['Depreciation & Final Accounts', 'SLM, WDV methods, trading/P&L/balance sheet with adjustments.', [['Final Accounts & Ind-AS-16', 'Accruals, prepayments, bad debts provision.', true]]],
  ]),
  makeSimpleSubject('BC201T', 'Financial Accounting – II', 4, 2, 'CBCS', 'Osmania University', 'Bills of exchange, consignment, joint ventures, partnership admission/retirement.', [
    ['Bills of Exchange', 'Dishonour, renewal, noting charges, accommodation bills.', [['Bills Accounting Entries', 'Drawer and drawee journal books.', true]]],
    ['Consignment Accounts', 'Del credere commission, normal/abnormal loss, unsold stock.', [['Consignment Valuation', 'Account sales and stock reserve.', true]]],
    ['Joint Ventures', 'Separate books vs memorandum joint venture account.', [['Joint Venture Methods', 'Profit sharing without separate firm.', true]]],
    ['Partnership Accounts', 'Goodwill valuation, admission, retirement, dissolution.', [['Goodwill & Dissolution', 'Garner vs Murray rule basics.', true]]],
  ]),
  makeSimpleSubject('BC301T', 'Advanced Accounting & Business Statistics', 4, 3, 'CBCS', 'Osmania University', 'Corporate share capital, debentures, central tendency, dispersion, and correlation.', [
    ['Issue & Forfeiture of Shares', 'Pro-rata allotment, reissue, debentures redemption.', [['Share Forfeiture & Reissue', 'Capital reserve calculation.', true]]],
    ['Central Tendency & Dispersion', 'Mean, median, mode, standard deviation, CV.', [['Measures of Dispersion', 'Comparing consistency of datasets.', true]]],
    ['Correlation & Regression', 'Karl Pearson, Spearman rank, regression equations.', [['Regression Prediction', 'Interpreting slopes and intercepts.', true]]],
    ['Index Numbers & Time Series', 'Laspeyres, Paasche, Fisher ideal index, trend lines.', [['Fisher Ideal Index', 'Time and factor reversal tests.', true]]],
  ]),
  makeSimpleSubject('BC401T', 'Income Tax & Corporate Accounting', 4, 4, 'CBCS', 'Osmania University', 'Heads of income, residential status, deductions, company final accounts, amalgamation.', [
    ['Residential Status & Salaries', 'Exemptions, HRA, perquisites, gratuity, standard deduction.', [['Salary Income Computation', 'Allowances and retirement benefits.', true]]],
    ['House Property, Capital Gains & Deductions', 'NAV, short/long-term gains, Section 80C/80D.', [['Section 80 Deductions', 'Gross total income to taxable income.', true]]],
    ['Company Final Accounts', 'Schedule III balance sheet, statement of P&L.', [['Schedule III Format', 'Reserves, surplus, contingent liabilities.', true]]],
    ['Amalgamation & Liquidation', 'AS-14 purchase consideration, liquidator final statement.', [['Purchase Consideration', 'Pooling vs purchase method.', true]]],
  ]),
  makeSimpleSubject('BC501T', 'Cost Accounting & Auditing', 4, 5, 'CBCS', 'Osmania University', 'Material/labour/overhead costing, process costing, audit planning, vouching, and internal control.', [
    ['Cost Sheet & Materials', 'EOQ, FIFO/LIFO, weighted average, stock levels.', [['Cost Sheet Preparation', 'Prime, works, total cost breakdown.', true]]],
    ['Process & Contract Costing', 'Abnormal gain/loss, WIP valuation, escalation clause.', [['Process Loss Valuation', 'Equivalent production units.', true]]],
    ['Auditing Standards & Planning', 'Audit programme, working papers, internal check.', [['Internal Control vs Check', 'Audit risk and materiality.', true]]],
    ['Vouching & Verification', 'Cash/sales vouching, assets verification, auditor report.', [['Qualified vs Unqualified Report', 'Statutory duties under Companies Act.', true]]],
  ]),
  makeSimpleSubject('BC601T', 'Management Accounting & GST', 4, 6, 'CBCS', 'Osmania University', 'Ratio analysis, cash flow, marginal costing, budgetary control, and GST compliance.', [
    ['Ratio & Cash Flow Analysis', 'Liquidity, solvency, profitability ratios, Ind-AS 7 cash flow.', [['Cash Flow Statement', 'Operating, investing, financing activities.', true]]],
    ['Marginal Costing & BEP', 'CVP analysis, P/V ratio, margin of safety, make/buy.', [['Break-Even Analysis', 'Decision making under limiting factor.', true]]],
    ['Budgets & Standard Costing', 'Flexible/cash budgets, material & labour variances.', [['Variance Analysis', 'Price, usage, rate, efficiency variances.', true]]],
    ['GST Framework', 'CGST, SGST, IGST, input tax credit, returns.', [['Input Tax Credit Rules', 'Place of supply and e-invoicing.', true]]],
  ]),
];

const DEGREE_BCOM_CA: RawSubjectDef[] = [
  ...DEGREE_BCOM_GEN.slice(0, 2).map((s) => ({ ...s })),
  makeSimpleSubject('BCCA101T', 'Fundamentals of Information Technology', 4, 1, 'CBCS', 'Osmania University', 'Hardware, software, OS, office suites, networking, and cyber safety for commerce.', [
    ['Computer Systems & Memory', 'CPU, RAM/ROM, secondary storage, I/O devices.', [['Hardware & Memory Hierarchy', 'Primary vs secondary storage comparison.', true]]],
    ['Operating Systems & Software', 'System vs application software, GUI, file management.', [['OS Functions', 'Process, memory, file, device management.', true]]],
    ['Spreadsheets & Business Tools', 'Formulas, pivot tables, charts, financial functions.', [['Excel for Accounting', 'VLOOKUP/XLOOKUP, Pivot tables, IF logic.', true]]],
    ['Networks & Cyber Security', 'LAN/WAN, internet protocols, phishing, digital signatures.', [['Safe Digital Banking', 'Encryption, OTP, firewall protection.', true]]],
  ]),
  makeSimpleSubject('BCCA301T', 'Programming with C & C++', 4, 3, 'CBCS', 'Osmania University', 'Structured C programming transitioning to OOP C++ for commercial applications.', [
    ['C Basics & Control Flow', 'Data types, operators, loops, switch statements.', [['C Control Structures', 'Selection and iteration logic.', true]]],
    ['Arrays, Functions & Files', 'Pointers, structures, sequential billing file I/O.', [['Structures & File I/O', 'Records management for business data.', true]]],
    ['OOP in C++', 'Classes, objects, constructors, encapsulation.', [['Classes & Overloading', 'Modelling invoices and accounts.', true]]],
    ['Inheritance & Polymorphism', 'Inheritance types, virtual functions, templates.', [['Runtime Polymorphism', 'Reusable accounting modules.', true]]],
  ]),
  makeSimpleSubject('BCCA401T', 'Web Technologies & Tally', 4, 4, 'CBCS', 'Osmania University', 'HTML/CSS/JS commerce interfaces and computerized accounting with Tally/GST.', [
    ['HTML & CSS Basics', 'Forms, tables, product catalogs, responsive grids.', [['E-Commerce Product Page', 'Clean forms and semantic markup.', true]]],
    ['JavaScript Basics', 'Cart calculations, validation, DOM updates.', [['Dynamic Invoice Math', 'Event listeners and validation.', true]]],
    ['Computerized Accounting', 'Ledgers, vouchers, inventory masters in Tally.', [['Voucher Entry Workflow', 'Contra, payment, receipt, sales vouchers.', true]]],
    ['GST Returns & Reports', 'GSTR-1/3B reconciliation, balance sheet exports.', [['Reconciliation & Controls', 'Audit trail and backup security.', true]]],
  ]),
  DEGREE_BCOM_GEN[4],
  makeSimpleSubject('BCCA601T', 'E-Commerce & Digital Marketing', 4, 6, 'CBCS', 'Osmania University', 'B2B/B2C models, payment gateways, SEO, analytics, and e-commerce law.', [
    ['E-Commerce Models', 'B2B, B2C, C2C, D2C, marketplace economics.', [['Platform Business Models', 'Unit economics and customer LTV.', true]]],
    ['Payment Systems & Security', 'UPI, cards, wallets, tokenization, SSL/TLS, chargebacks.', [['UPI & Gateway Flow', 'PCI-DSS compliance and fraud checks.', true]]],
    ['SEO, SEM & Social Media', 'Keywords, funnel optimization, conversion tracking.', [['Performance Marketing', 'ROAS, CTR, CAC calculation.', true]]],
    ['Cyber Law & Privacy', 'IT Act overview, consumer protection, consent.', [['E-Commerce Compliance', 'Refund policy and data privacy obligations.', true]]],
  ]),
];

const DEGREE_BBA: RawSubjectDef[] = [
  makeSimpleSubject('BB101T', 'Principles of Management', 4, 1, 'CBCS', 'Osmania University', 'Management theory, planning, organizing, staffing, directing, and controlling.', [
    ['Introduction & Management Thought', 'Art/science/profession, Taylor, Fayol, Weber, Mayo, contingency.', [['Fayol 14 Principles & Taylor', 'Classical vs human relations evolution.', true]]],
    ['Planning & Decision Making', 'Objectives, strategies, forecasting, rational decision model.', [['Planning Process & Types', 'Strategic vs operational plans.', true]]],
    ['Organizing & Delegation', 'Departmentalization, span of control, line-staff, decentralization.', [['Authority & Accountability', 'Overcoming barriers to delegation.', true]]],
    ['Staffing, Directing & Controlling', 'Recruitment, communication, control standards, MIS.', [['Control Process', 'Feedforward, concurrent, feedback controls.', true]]],
  ]),
  makeSimpleSubject('BB201T', 'Organizational Behavior & Marketing', 4, 2, 'CBCS', 'Osmania University', 'Motivation, leadership, group dynamics, STP marketing, and 4Ps marketing mix.', [
    ['Individual & Motivation', 'Perception, personality, Maslow, Herzberg, McGregor X/Y.', [['Motivation Theories', 'Comparing content vs process theories.', true]]],
    ['Leadership & Culture', 'Transformational/transactional styles, conflict, change.', [['Leadership Styles', 'Kurt Lewin change management model.', true]]],
    ['Marketing Foundations & STP', 'Segmentation, targeting, positioning, consumer behaviour.', [['STP Framework', 'Building clear brand positioning.', true]]],
    ['Marketing Mix (4Ps)', 'Product lifecycle, pricing, distribution, promotion.', [['PLC & Pricing Strategies', 'Skimming, penetration, omnichannel.', true]]],
  ]),
  makeSimpleSubject('BB301T', 'Financial & Human Resource Management', 4, 3, 'CBCS', 'Osmania University', 'Time value of money, capital budgeting, working capital, training, and appraisal.', [
    ['Time Value & Capital Budgeting', 'NPV, IRR, payback, profitability index.', [['NPV vs IRR', 'Project selection under capital rationing.', true]]],
    ['Cost of Capital & Working Capital', 'WACC, leverage, cash/inventory/receivables cycle.', [['WACC & Leverage', 'Operating vs financial leverage.', true]]],
    ['HRM Acquisition & Development', 'Job analysis, recruitment, selection, onboarding, training.', [['Training Evaluation', 'Kirkpatrick 4-level model.', true]]],
    ['Performance & Compensation', '360-degree feedback, MBO, wage structures, labour laws.', [['MBO & Appraisal Bias', 'Fair KPI design and retention.', true]]],
  ]),
  makeSimpleSubject('BB401T', 'Operations Management & Business Law', 4, 4, 'CBCS', 'Osmania University', 'Facility layout, capacity planning, TQM, Contract Act, Sale of Goods, and Companies Act.', [
    ['Operations & Quality', 'Plant layout, capacity, MRP, TQM, ISO 9001.', [['TQM & Capacity Planning', 'Six Sigma and service quality gaps.', true]]],
    ['Supply Chain & Inventory', 'Vendor evaluation, EOQ, ABC/VED analysis.', [['ABC & Inventory Control', 'Reducing stockouts and holding costs.', true]]],
    ['Indian Contract Act', 'Offer, acceptance, consideration, breach, indemnity.', [['Essential Elements of Contract', 'Void vs voidable agreements.', true]]],
    ['Company & Consumer Law', 'Incorporation, MOA/AOA, directors, consumer rights.', [['Corporate Governance', 'Duties of independent directors.', true]]],
  ]),
  makeSimpleSubject('BB501T', 'Entrepreneurship & Research Methodology', 4, 5, 'CBCS', 'Osmania University', 'Startup ideation, business plans, funding, research design, sampling, and reporting.', [
    ['Entrepreneurship Process', 'Opportunity recognition, lean canvas, MVP validation.', [['Lean Startup Canvas', 'Problem-solution fit before scaling.', true]]],
    ['Startup Finance & IPR', 'Bootstrapping, angel/VC, patents, trademarks, copyrights.', [['Term Sheets & IPR', 'Valuation dilution and IP protection.', true]]],
    ['Research Design & Sampling', 'Exploratory/descriptive, probability vs non-probability.', [['Questionnaire Design', 'Avoiding leading questions and bias.', true]]],
    ['Data Analysis & Reporting', 'Hypothesis testing, report writing, ethics, citations.', [['Executive Research Reports', 'Translating stats into recommendations.', true]]],
  ]),
  makeSimpleSubject('BB601T', 'Strategic Management & International Business', 4, 6, 'CBCS', 'Osmania University', 'SWOT, Porter Five Forces, BCG matrix, global entry modes, and WTO.', [
    ['Environmental Analysis', 'PESTLE, SWOT, Porter Five Forces, value chain.', [['Porter Five Forces', 'Assessing industry profitability.', true]]],
    ['Corporate & Business Strategy', 'Cost leadership, differentiation, BCG matrix, M&A.', [['Generic Strategies', 'Sustaining competitive advantage.', true]]],
    ['Strategy Implementation', 'Balanced scorecard, governance, turnaround.', [['Balanced Scorecard', 'Aligning financial, customer, internal, learning KPIs.', true]]],
    ['International Business', 'FDI, licensing, franchising, exchange rates, WTO.', [['Global Market Entry', 'Standardization vs localization trade-off.', true]]],
  ]),
];

const DEGREE_BA: RawSubjectDef[] = [
  makeSimpleSubject('BA101T', 'Understanding Political Theory', 4, 1, 'CBCS', 'Osmania University', 'Political theory, State theories, liberty, equality, justice, ideologies, and institutions.', [
    ['Political Theory & State', 'Normative vs empirical, Divine/Social Contract/Evolutionary theories.', [['Origin of State & Sovereignty', 'Power, authority, legitimacy distinctions.', true]]],
    ['Liberty, Equality & Justice', 'Liberal, Marxist, feminist perspectives on rights and justice.', [['John Rawls Justice Theory', 'Veil of ignorance and difference principle.', true]]],
    ['Political Ideologies', 'Liberalism, nationalism, multiculturalism, identity politics.', [['Ideological Debates', 'Balancing unity with plural identity.', true]]],
    ['Institutions & Functions', 'Legislature, executive, judiciary, bureaucracy, media.', [['Separation of Powers', 'Checks and balances in democracies.', true]]],
  ]),
  makeSimpleSubject('BA201T', 'Indian Constitution & Governance', 4, 2, 'CBCS', 'Osmania University', 'Preamble, Fundamental Rights, DPSP, federalism, Parliament, and judiciary.', [
    ['Preamble & Fundamental Rights', 'Articles 12–35, writs, basic structure doctrine.', [['Fundamental Rights & Writs', 'Article 32 constitutional remedies.', true]]],
    ['DPSP & Fundamental Duties', 'Socialist, Gandhian, liberal principles, enforceable limits.', [['Rights vs DPSP Balance', 'Directive principles shaping welfare policy.', true]]],
    ['Union & State Executive', 'President, PM, Cabinet, Governor, federalism trends.', [['Parliamentary System', 'Cooperative vs competitive federalism.', true]]],
    ['Judiciary & Amendments', 'Judicial review, PIL, Article 368 amendment process.', [['Basic Structure Doctrine', 'Kesavananda Bharati landmark ruling.', true]]],
  ]),
  makeSimpleSubject('BA301T', 'Micro & Macro Economics', 4, 3, 'CBCS', 'Osmania University', 'Demand/supply, elasticity, market structures, GDP, inflation, monetary and fiscal policy.', [
    ['Demand, Supply & Elasticity', 'Price/income/cross elasticity, consumer surplus.', [['Elasticity Applications', 'Tax incidence and total revenue test.', true]]],
    ['Market Structures', 'Perfect competition, monopoly, monopolistic, oligopoly.', [['Monopoly vs Perfect Comp.', 'Deadweight loss and price discrimination.', true]]],
    ['National Income & Inflation', 'GDP, GNP, CPI/WPI, demand-pull vs cost-push inflation.', [['GDP Measurement Methods', 'Production, income, expenditure approaches.', true]]],
    ['Monetary & Fiscal Policy', 'RBI tools, repo rate, fiscal deficit, multiplier.', [['Keynesian Multiplier', 'Stabilizing recessions and inflation.', true]]],
  ]),
  makeSimpleSubject('BA401T', 'Modern Indian History', 4, 4, 'CBCS', 'Osmania University', '1857 revolt, socio-religious reforms, freedom struggle, and post-independence integration.', [
    ['1857 & Socio-Religious Reforms', 'Brahmo Samaj, Arya Samaj, education, women reforms.', [['Reform Movements Impact', 'Intellectual roots of Indian nationalism.', true]]],
    ['National Movement (1885–1919)', 'Moderates, extremists, Swadeshi, Home Rule.', [['Swadeshi & Partition', 'Shift from petitions to mass mobilization.', true]]],
    ['Gandhian Era (1919–1947)', 'Non-Cooperation, Civil Disobedience, Quit India.', [['Satyagraha & Quit India', 'Role of peasants, workers, and women.', true]]],
    ['Integration & Constitution', 'Princely states, linguistic reorganization, planning.', [['Nation Building', 'Democratic consolidation post-1947.', true]]],
  ]),
  makeSimpleSubject('BA501T', 'Public Administration & Policy', 4, 5, 'CBCS', 'Osmania University', 'POSDCORB, bureaucracy, budgeting, e-governance, and public policy cycle.', [
    ['Administrative Thinkers', 'Wilson, Weber bureaucracy, Simon bounded rationality.', [['Weber Bureaucracy Model', 'Merits and red-tape dysfunctions.', true]]],
    ['Public Policy Cycle', 'Agenda setting, formulation, implementation, evaluation.', [['Evidence-Based Policy', 'Measuring social programme outcomes.', true]]],
    ['Budgeting & Accountability', 'Performance/zero-based budgeting, CAG, RTI.', [['RTI & Social Audit', 'Strengthening transparent governance.', true]]],
    ['E-Governance & Local Bodies', '73rd/74th Amendments, Panchayati Raj, digital services.', [['Decentralization', 'Empowering urban and rural local governments.', true]]],
  ]),
  makeSimpleSubject('BA601T', 'International Relations & Sociology', 4, 6, 'CBCS', 'Osmania University', 'Realism, liberalism, UN system, Indian foreign policy, social stratification, and change.', [
    ['IR Theories', 'Realism, liberalism, constructivism, balance of power.', [['Realism vs Liberalism', 'Explaining conflict and international cooperation.', true]]],
    ['UN & Global Institutions', 'Security Council, peacekeeping, IMF, WTO, climate pacts.', [['Multilateral Challenges', 'Reforming global governance.', true]]],
    ['Indian Foreign Policy', 'Non-alignment, Act East, neighbourhood, strategic autonomy.', [['Strategic Autonomy', 'Balancing global partnerships.', true]]],
    ['Social Stratification & Change', 'Caste, class, gender, urbanization, digital society.', [['Social Mobility', 'Education and policy driving inclusion.', true]]],
  ]),
];

function buildBtechBranchSubjects(branchCode: string): RawSubjectDef[] {
  switch (branchCode) {
    case 'CSE':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...COMPUTING_SEM3, ...COMPUTING_SEM4, ...COMPUTING_SEM5, ...COMPUTING_SEM6, ...COMPUTING_SEM7, ...COMPUTING_SEM8];
    case 'IT':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...COMPUTING_SEM3, ...COMPUTING_SEM4, ...COMPUTING_SEM5, ...COMPUTING_SEM6, ...COMPUTING_SEM7, ...COMPUTING_SEM8];
    case 'CSE-AIML':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...COMPUTING_SEM3, ...COMPUTING_SEM4, COMPUTING_SEM5[0], COMPUTING_SEM5[2], ...AIML_SPECIAL, COMPUTING_SEM6[0], ...COMPUTING_SEM7, ...COMPUTING_SEM8];
    case 'CSE-DS':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...COMPUTING_SEM3, ...COMPUTING_SEM4, COMPUTING_SEM5[0], COMPUTING_SEM5[2], ...DS_SPECIAL, COMPUTING_SEM6[0], ...COMPUTING_SEM7, ...COMPUTING_SEM8];
    case 'ECE':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...ECE_CORE];
    case 'EEE':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...EEE_CORE];
    case 'MECH':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...MECH_CORE];
    case 'CIVIL':
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2, ...CIVIL_CORE];
    default:
      return [...JNTUH_COMMON_SEM1, ...JNTUH_COMMON_SEM2];
  }
}

function buildDegreeBranchSubjects(branchCode: string): RawSubjectDef[] {
  switch (branchCode) {
    case 'BSC-CS':
      return DEGREE_BSC_CS;
    case 'BSC-MATH':
      return DEGREE_BSC_MATH;
    case 'BSC-PHY':
      return DEGREE_BSC_PHY;
    case 'BSC-CHEM':
      return DEGREE_BSC_CHEM;
    case 'BCOM-GEN':
      return DEGREE_BCOM_GEN;
    case 'BCOM-CA':
      return DEGREE_BCOM_CA;
    case 'BBA':
      return DEGREE_BBA;
    case 'BA':
      return DEGREE_BA;
    default:
      return DEGREE_BSC_CS;
  }
}

export interface OfficialCatalogBundle {
  programmes: Omit<Programme, 'createdAt' | 'updatedAt'>[];
  branches: Omit<Branch, 'createdAt' | 'updatedAt'>[];
  curricula: Omit<Curriculum, 'createdAt' | 'updatedAt'>[];
  subjects: Subject[];
  unitsBySubject: Record<string, Unit[]>;
  topicsByUnit: Record<string, Topic[]>;
  topicsBySubject: Record<string, Topic[]>;
  stats: {
    btechSubjects: number;
    degreeSubjects: number;
    totalUnits: number;
    totalTopics: number;
  };
}

let cachedBundle: OfficialCatalogBundle | null = null;

export function getOfficialSyllabusCatalog(): OfficialCatalogBundle {
  if (cachedBundle) return cachedBundle;

  const skeleton = buildOfficialCurriculumSkeleton();
  const subjects: Subject[] = [];
  const unitsBySubject: Record<string, Unit[]> = {};
  const topicsByUnit: Record<string, Topic[]> = {};
  const topicsBySubject: Record<string, Topic[]> = {};
  const subjectCountsByCur = new Map<string, number>();

  let totalUnits = 0;
  let totalTopics = 0;

  for (const branch of skeleton.branches) {
    const rawList =
      branch.programmeId === 'btech'
        ? buildBtechBranchSubjects(branch.code)
        : buildDegreeBranchSubjects(branch.code);

    for (const raw of rawList) {
      const subjectId = sanitizeFirestoreId(
        `${branch.programmeId}-${branch.branchId}-${raw.code}-s${raw.semester}`
      );
      const subject: Subject = {
        subjectId,
        programmeId: branch.programmeId,
        branchId: branch.branchId,
        university: raw.university,
        academicYear: Math.ceil(raw.semester / 2),
        semester: raw.semester,
        semesterLabel: getSemesterLabel(raw.semester, branch.programmeId),
        name: raw.name,
        code: raw.code,
        regulation: raw.regulation,
        credits: raw.credits,
        description: raw.description,
        dataStatus: 'verified',
        sourceDocument:
          branch.programmeId === 'btech'
            ? `JNTUH ${raw.regulation} Official Curriculum`
            : 'Osmania University CBCS Official Curriculum',
        publicationStatus: 'published',
      };
      subjects.push(subject);

      const curKey = `${branch.programmeId}::${branch.branchId}::${raw.semester}`;
      subjectCountsByCur.set(curKey, (subjectCountsByCur.get(curKey) || 0) + 1);

      const sUnits: Unit[] = [];
      const sTopics: Topic[] = [];

      for (const ru of raw.units) {
        const unitId = sanitizeFirestoreId(`${subjectId}-u${ru.unitNumber}`);
        sUnits.push({
          unitId,
          subjectId,
          programmeId: branch.programmeId,
          unitNumber: ru.unitNumber,
          title: ru.title,
          syllabusSummary: ru.summary,
          publicationStatus: 'published',
        });
        totalUnits++;

        const uTopics: Topic[] = ru.topics.map((rt, idx) => {
          const topicId = sanitizeFirestoreId(`${unitId}-t${idx + 1}`);
          totalTopics++;
          return {
            topicId,
            subjectId,
            unitId,
            programmeId: branch.programmeId,
            title: rt.title,
            content: rt.content,
            subtopics: rt.subtopics || [],
            isImportant: Boolean(rt.isImportant),
            sourceType: 'syllabus',
            publicationStatus: 'published',
            orderIndex: idx,
          };
        });
        topicsByUnit[unitId] = uTopics;
        sTopics.push(...uTopics);
      }

      unitsBySubject[subjectId] = sUnits;
      topicsBySubject[subjectId] = sTopics;
    }
  }

  const curricula = skeleton.curricula.map((cur) => {
    const count = subjectCountsByCur.get(`${cur.programmeId}::${cur.branchId}::${cur.semester}`) || 0;
    return {
      ...cur,
      university: cur.programmeId === 'btech' ? 'JNTUH' : 'Osmania University',
      status: count > 0 ? ('published' as const) : cur.status,
      subjectCount: count,
    };
  });

  const programmes = skeleton.programmes.map((p) => ({
    ...p,
    university: p.programmeId === 'btech' ? 'JNTUH' : 'Osmania University (CBCS)',
    description:
      p.programmeId === 'btech'
        ? 'Complete four-year JNTUH B.Tech curriculum (R25/R22) across all 8 engineering branches with instant AI answers for every topic.'
        : 'Complete three-year Osmania University CBCS Degree curriculum across all 8 undergraduate streams with instant AI answers for every topic.',
  }));

  cachedBundle = {
    programmes,
    branches: skeleton.branches,
    curricula,
    subjects,
    unitsBySubject,
    topicsByUnit,
    topicsBySubject,
    stats: {
      btechSubjects: subjects.filter((s) => s.programmeId === 'btech').length,
      degreeSubjects: subjects.filter((s) => s.programmeId === 'degree').length,
      totalUnits,
      totalTopics,
    },
  };
  return cachedBundle;
}

export function mergeCatalogWithFirestore(
  firestoreProgrammes: Programme[],
  firestoreBranches: Branch[],
  firestoreSubjects: Subject[],
  firestoreTopicsBySubject: Record<string, Topic[]>
): {
  programmes: Programme[];
  btechBranches: Branch[];
  degreeBranches: Branch[];
  btechSubjects: Subject[];
  degreeSubjects: Subject[];
  topicsBySubject: Record<string, Topic[]>;
} {
  const catalog = getOfficialSyllabusCatalog();

  const progMap = new Map<string, Programme>();
  for (const p of catalog.programmes) progMap.set(p.programmeId, p);
  for (const p of firestoreProgrammes) progMap.set(p.programmeId, p);

  const branchMap = new Map<string, Branch>();
  for (const b of catalog.branches) branchMap.set(b.branchId, b);
  for (const b of firestoreBranches) branchMap.set(b.branchId, b);

  const subjectMap = new Map<string, Subject>();
  for (const s of catalog.subjects) subjectMap.set(s.subjectId, s);
  for (const s of firestoreSubjects) {
    if (!s.publicationStatus || s.publicationStatus === 'published') {
      subjectMap.set(s.subjectId, s);
    }
  }

  const mergedTopics: Record<string, Topic[]> = { ...catalog.topicsBySubject };
  for (const [sid, tlist] of Object.entries(firestoreTopicsBySubject)) {
    if (tlist && tlist.length > 0) mergedTopics[sid] = tlist;
  }

  const allBranches = Array.from(branchMap.values());
  const allSubjects = Array.from(subjectMap.values());

  return {
    programmes: Array.from(progMap.values()),
    btechBranches: allBranches.filter((b) => b.programmeId === 'btech'),
    degreeBranches: allBranches.filter((b) => b.programmeId === 'degree'),
    btechSubjects: allSubjects.filter((s) => s.programmeId === 'btech'),
    degreeSubjects: allSubjects.filter((s) => s.programmeId === 'degree'),
    topicsBySubject: mergedTopics,
  };
}

export function getCatalogUnitsAndTopicsForSubject(subjectId: string): {
  units: Unit[];
  topicsByUnit: Record<string, Topic[]>;
} {
  const catalog = getOfficialSyllabusCatalog();
  const units = catalog.unitsBySubject[subjectId] || [];
  const topicsByUnit: Record<string, Topic[]> = {};
  for (const u of units) {
    topicsByUnit[u.unitId] = catalog.topicsByUnit[u.unitId] || [];
  }
  return { units, topicsByUnit };
}

export function getBranchesForProgramme(programmeId: ProgrammeId): Branch[] {
  return getOfficialSyllabusCatalog().branches.filter((b) => b.programmeId === programmeId);
}
