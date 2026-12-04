import { useId, useRef, useState } from 'react'
import { useDismiss } from './useDismiss'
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

const RECOMMENDED = ['star', 'heart', 'book', 'film', 'music', 'camera', 'gamepad', 'landmark', 'palette', 'utensils', 'folder', 'briefcase']
const LABELS: Record<string, string> = {
  star: 'Étoile', heart: 'Cœur', book: 'Livre', film: 'Cinéma', music: 'Musique', camera: 'Photo', gamepad: 'Jeux vidéo',
  landmark: 'Musée / monument', palette: 'Art / exposition', utensils: 'Cuisine', folder: 'Dossier', briefcase: 'Travail',
  plane: 'Avion', car: 'Voiture', cup: 'Verre', gift: 'Cadeau', paw: 'Patte', calendar: 'Calendrier',
  home: 'Maison', clock: 'Horloge', leaf: 'Feuille', health: 'Santé', wallet: 'Portefeuille', cat: 'Chat', dog: 'Chien'
}
const searchable = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }): JSX.Element {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')
  useDismiss(id, open, () => setOpen(false))
  const term = searchable(query.trim())
  const choices = term ? Object.keys(LUCIDE_ICONS).filter((name) => searchable(`${name} ${LABELS[name] ?? ''}`).includes(term))
    : all ? Object.keys(LUCIDE_ICONS) : [...new Set([value, ...RECOMMENDED])].filter((name) => LUCIDE_ICONS[name])
  return (
    <div className="icon-picker-wrap" data-pop={id} onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        trigger.current?.focus()
      }
    }}>
      <button ref={trigger} type="button" className="db-btn icon-picker-toggle" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => { setOpen(!open); setAll(false); setQuery('') }}>
        <IconView name={value} /> Changer le picto
      </button>
      {open && <div id={id} className="icon-picker-panel">
        <input aria-label="Rechercher un picto" placeholder="Rechercher un picto" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="icon-picker" role="group" aria-label="Pictos disponibles">
          {choices.map((name) => <button key={name} type="button" aria-label={LABELS[name] ?? name} aria-pressed={name === value}
            className={`icon-picker-btn${name === value ? ' active' : ''}`} title={LABELS[name] ?? name} onClick={() => {
              onChange(name)
              setOpen(false)
              trigger.current?.focus()
            }}><IconView name={name} /></button>)}
        </div>
        {choices.length === 0 && <p role="status">Aucun picto trouvé.</p>}
        {!term && <button type="button" className="db-btn icon-picker-more" onClick={() => setAll(!all)}>
          {all ? 'Voir les suggestions' : 'Voir tout le catalogue'}
        </button>}
      </div>}
    </div>
  )
}
