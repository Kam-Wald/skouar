import {
  Archive, Baby, BatteryCharging, BedDouble, Bell, Bike, Bird, BookMarked, BookOpen, Brain,
  Briefcase, Cake, Calculator, Calendar, CalendarDays, Camera, Car, Carrot, Cat, ChartBar,
  ChefHat, Church, Clapperboard, ClipboardList, Clock, Cloud, Code, Coffee, Coins, Compass,
  Cookie, Crown, Dog, Dumbbell, Ear, Eye, FileText, Film, Fish, Flag, FlaskConical,
  Flower2, Folder, Gamepad2, Ghost, Gift, Globe, GraduationCap, Guitar, Hammer, Heart,
  HeartPulse, Home, IceCreamBowl, Key, Landmark, Laptop, Leaf, Library, Lightbulb, MapPin,
  Medal, Megaphone, Microscope, Milk, Moon, Mountain, Music, Newspaper, NotebookPen, Nut,
  Palette, Panda, Paperclip, PartyPopper, PawPrint, PenTool, Percent, Phone, PiggyBank, Pill,
  Plane, Pizza, Sprout, Plug, Plus, Puzzle, Rabbit, Rocket, Salad, Scale, School, Scissors,
  ScrollText, Search, Shield, Shirt, ShoppingBag, ShoppingCart, ShowerHead, Sofa, Sparkles,
  Speech, Star, Sun, Sword, Target, Tent, Thermometer, ThumbsUp, Ticket, Timer, Train,
  TreePine, Trophy, Tv, Umbrella, Utensils, Wallet, Wine, Watch, Waves, Wrench, type LucideIcon
} from 'lucide-react'

export const LUCIDE_ICONS: Record<string, LucideIcon> = {
  book: BookOpen,
  briefcase: Briefcase,
  cake: Cake,
  camera: Camera,
  car: Car,
  cup: Wine,
  dumbbell: Dumbbell,
  film: Film,
  gamepad: Gamepad2,
  gift: Gift,
  hammer: Hammer,
  heart: Heart,
  home: Home,
  key: Key,
  leaf: Leaf,
  bulb: Lightbulb,
  music: Music,
  palette: Palette,
  piggy: PiggyBank,
  plane: Plane,
  cart: ShoppingCart,
  star: Star,
  utensils: Utensils,
  wrench: Wrench,
  archive: Archive, baby: Baby, battery: BatteryCharging, bed: BedDouble, bell: Bell, bike: Bike,
  bird: Bird, bookmark: BookMarked, brain: Brain, calculator: Calculator, calendar: Calendar,
  calendar2: CalendarDays, carrot: Carrot, cat: Cat, chart: ChartBar, chef: ChefHat, church: Church,
  clapper: Clapperboard, clipboard: ClipboardList, clock: Clock, cloud: Cloud, code: Code,
  coffee: Coffee, coins: Coins, compass: Compass, cookie: Cookie, couch: Sofa, crown: Crown,
  dog: Dog, ear: Ear, eye: Eye, file: FileText, fish: Fish, flag: Flag, flask: FlaskConical,
  flower: Flower2, folder: Folder, ghost: Ghost, globe: Globe, graduation: GraduationCap,
  guitar: Guitar, health: HeartPulse, icecream: IceCreamBowl, landmark: Landmark, laptop: Laptop,
  library: Library, map: MapPin, medal: Medal, megaphone: Megaphone, microscope: Microscope,
  milk: Milk, moon: Moon, mountain: Mountain, newspaper: Newspaper, notebook: NotebookPen,
  nut: Nut, panda: Panda, paperclip: Paperclip, party: PartyPopper, paw: PawPrint, pen: PenTool,
  percent: Percent, phone: Phone, pill: Pill, pizza: Pizza, plant: Sprout, plug: Plug, plus: Plus,
  puzzle: Puzzle, rabbit: Rabbit, rocket: Rocket, salad: Salad, scale: Scale, school: School,
  scissors: Scissors, scroll: ScrollText, search: Search, shield: Shield, shirt: Shirt,
  bag: ShoppingBag, shower: ShowerHead, sofa: Sofa, sparkles: Sparkles, speech: Speech, sun: Sun,
  sword: Sword, target: Target, tent: Tent, thermometer: Thermometer, thumbs: ThumbsUp,
  ticket: Ticket, timer: Timer, train: Train, tree: TreePine, trophy: Trophy, tv: Tv,
  umbrella: Umbrella, wallet: Wallet, watch: Watch, waves: Waves
}

export function IconView({ name, size = 16 }: { name: string; size?: number }): JSX.Element {
  const C = LUCIDE_ICONS[name] ?? Star
  return <C size={size} aria-hidden />
}

export default function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }): JSX.Element {
  return (
    <div className="icon-picker" role="listbox" aria-label="Icône du dossier">
      {Object.entries(LUCIDE_ICONS).map(([name, C]) => (
        <button
          key={name}
          type="button"
          role="option"
          aria-selected={value === name}
          className={`icon-picker-btn${value === name ? ' active' : ''}`}
          onClick={() => onChange(name)}
          title={name}
        >
          <C size={16} aria-hidden />
        </button>
      ))}
    </div>
  )
}
