import recordyaml from '../sample/components/record/record.component.yml'
import recordtwig from '../sample/components/record/record.twig'
import recordcss from '../sample/components/record/record.css'
import departureyaml from '../sample/components/departure/departure.component.yml'
import departuretwig from '../sample/components/departure/departure.twig'
import departurecss from '../sample/components/departure/departure.css'
import exhibitionyaml from '../sample/components/exhibition/exhibition.component.yml'
import exhibitiontwig from '../sample/components/exhibition/exhibition.twig'
import exhibitioncss from '../sample/components/exhibition/exhibition.css'
export const examples = [
  {
    name: 'Record release',
    slug: 'record',
    yaml: recordyaml,
    css: recordcss,
    twig: recordtwig,
  },
  {
    name: 'Train departure',
    slug: 'departure',
    yaml: departureyaml,
    css: departurecss,
    twig: departuretwig,
  },
  {
    name: 'Exhibition listing',
    slug: 'exhibition',
    yaml: exhibitionyaml,
    css: exhibitioncss,
    twig: exhibitiontwig,
  },
]
