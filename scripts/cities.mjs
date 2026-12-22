// Cities offered by the place search: name, country as spelled in
// data/world-110m.json, longitude, latitude. Coordinates are rounded to 0.1°,
// far finer than the 2° grid they are matched to. The build checks that each
// one falls in or beside its country.

export const CITIES = `
Abidjan|Côte d'Ivoire|-4.0|5.4
Abuja|Nigeria|7.5|9.1
Accra|Ghana|-0.2|5.6
Addis Ababa|Ethiopia|38.7|9.0
Ahmedabad|India|72.6|23.0
Algiers|Algeria|3.1|36.7
Almaty|Kazakhstan|76.9|43.2
Amman|Jordan|35.9|31.9
Amsterdam|Netherlands|4.9|52.4
Anchorage|United States of America|-149.9|61.2
Ankara|Turkey|32.9|39.9
Antananarivo|Madagascar|47.5|-18.9
Athens|Greece|23.7|38.0
Atlanta|United States of America|-84.4|33.7
Auckland|New Zealand|174.8|-36.9
Baghdad|Iraq|44.4|33.3
Baku|Azerbaijan|49.9|40.4
Bamako|Mali|-8.0|12.6
Bangkok|Thailand|100.5|13.8
Barcelona|Spain|2.2|41.4
Beijing|China|116.4|39.9
Beirut|Lebanon|35.5|33.9
Belgrade|Serbia|20.5|44.8
Bengaluru|India|77.6|13.0
Berlin|Germany|13.4|52.5
Bogotá|Colombia|-74.1|4.7
Boston|United States of America|-71.1|42.4
Brasília|Brazil|-47.9|-15.8
Brisbane|Australia|153.0|-27.5
Brussels|Belgium|4.4|50.8
Bucharest|Romania|26.1|44.4
Budapest|Hungary|19.0|47.5
Buenos Aires|Argentina|-58.4|-34.6
Cairo|Egypt|31.2|30.0
Cape Town|South Africa|18.4|-33.9
Caracas|Venezuela|-66.9|10.5
Casablanca|Morocco|-7.6|33.6
Chennai|India|80.3|13.1
Chicago|United States of America|-87.6|41.9
Colombo|Sri Lanka|79.9|6.9
Copenhagen|Denmark|12.6|55.7
Dakar|Senegal|-17.4|14.7
Dallas|United States of America|-96.8|32.8
Damascus|Syria|36.3|33.5
Dar es Salaam|Tanzania|39.3|-6.8
Darwin|Australia|130.8|-12.5
Delhi|India|77.2|28.6
Denver|United States of America|-105.0|39.7
Dhaka|Bangladesh|90.4|23.8
Doha|Qatar|51.5|25.3
Dubai|United Arab Emirates|55.3|25.2
Dublin|Ireland|-6.3|53.3
Edinburgh|United Kingdom|-3.2|55.9
Guangzhou|China|113.3|23.1
Guatemala City|Guatemala|-90.5|14.6
Hanoi|Vietnam|105.8|21.0
Harare|Zimbabwe|31.0|-17.8
Havana|Cuba|-82.4|23.1
Helsinki|Finland|24.9|60.2
Ho Chi Minh City|Vietnam|106.7|10.8
Hong Kong|China|114.2|22.3
Houston|United States of America|-95.4|29.8
Hyderabad|India|78.5|17.4
Istanbul|Turkey|29.0|41.0
Jakarta|Indonesia|106.8|-6.2
Johannesburg|South Africa|28.0|-26.2
Kabul|Afghanistan|69.2|34.5
Kampala|Uganda|32.6|0.3
Karachi|Pakistan|67.0|24.9
Kathmandu|Nepal|85.3|27.7
Khartoum|Sudan|32.5|15.6
Kinshasa|Dem. Rep. Congo|15.3|-4.3
Kolkata|India|88.4|22.6
Kuala Lumpur|Malaysia|101.7|3.1
Kyiv|Ukraine|30.5|50.5
La Paz|Bolivia|-68.1|-16.5
Lagos|Nigeria|3.4|6.5
Lahore|Pakistan|74.3|31.5
Lima|Peru|-77.0|-12.0
Lisbon|Portugal|-9.1|38.7
London|United Kingdom|-0.1|51.5
Los Angeles|United States of America|-118.2|34.1
Luanda|Angola|13.2|-8.8
Lucknow|India|80.9|26.8
Lusaka|Zambia|28.3|-15.4
Madrid|Spain|-3.7|40.4
Manila|Philippines|121.0|14.6
Maputo|Mozambique|32.6|-25.9
Melbourne|Australia|145.0|-37.8
Mexico City|Mexico|-99.1|19.4
Miami|United States of America|-80.2|25.8
Minsk|Belarus|27.6|53.9
Mogadishu|Somalia|45.3|2.0
Montevideo|Uruguay|-56.2|-34.9
Montreal|Canada|-73.6|45.5
Moscow|Russia|37.6|55.8
Mumbai|India|72.9|19.1
Munich|Germany|11.6|48.1
Nairobi|Kenya|36.8|-1.3
New York|United States of America|-74.0|40.7
Niamey|Niger|2.1|13.5
Nuuk|Greenland|-51.7|64.2
Osaka|Japan|135.5|34.7
Oslo|Norway|10.8|59.9
Ottawa|Canada|-75.7|45.4
Ouagadougou|Burkina Faso|-1.5|12.4
Paris|France|2.4|48.9
Patna|India|85.1|25.6
Perth|Australia|115.9|-32.0
Phnom Penh|Cambodia|104.9|11.6
Phoenix|United States of America|-112.1|33.4
Port Moresby|Papua New Guinea|147.2|-9.4
Prague|Czechia|14.4|50.1
Pune|India|73.9|18.5
Punta Arenas|Chile|-70.9|-53.2
Quito|Ecuador|-78.5|-0.2
Reykjavik|Iceland|-21.9|64.1
Riga|Latvia|24.1|56.9
Rio de Janeiro|Brazil|-43.2|-22.9
Riyadh|Saudi Arabia|46.7|24.7
Rome|Italy|12.5|41.9
San Francisco|United States of America|-122.4|37.8
Santiago|Chile|-70.7|-33.4
Santo Domingo|Dominican Rep.|-69.9|18.5
São Paulo|Brazil|-46.6|-23.6
Seattle|United States of America|-122.3|47.6
Seoul|South Korea|127.0|37.6
Shanghai|China|121.5|31.2
Singapore|Malaysia|103.8|1.4
Sofia|Bulgaria|23.3|42.7
Stockholm|Sweden|18.1|59.3
Suva|Fiji|178.4|-18.1
Sydney|Australia|151.2|-33.9
Taipei|Taiwan|121.6|25.0
Tashkent|Uzbekistan|69.2|41.3
Tehran|Iran|51.4|35.7
Tel Aviv|Israel|34.8|32.1
Tokyo|Japan|139.7|35.7
Toronto|Canada|-79.4|43.7
Tripoli|Libya|13.2|32.9
Tunis|Tunisia|10.2|36.8
Ulaanbaatar|Mongolia|106.9|47.9
Vancouver|Canada|-123.1|49.3
Vienna|Austria|16.4|48.2
Warsaw|Poland|21.0|52.2
Washington, D.C.|United States of America|-77.0|38.9
Wellington|New Zealand|174.8|-41.3
Wuhan|China|114.3|30.6
Yakutsk|Russia|129.7|62.0
Yangon|Myanmar|96.2|16.8
Yellowknife|Canada|-114.4|62.5
Zagreb|Croatia|16.0|45.8
Zurich|Switzerland|8.5|47.4
`.trim().split("\n").map((line) => { const [name, country, lon, lat] = line.split("|"); return { name, country, lon: +lon, lat: +lat }; });
