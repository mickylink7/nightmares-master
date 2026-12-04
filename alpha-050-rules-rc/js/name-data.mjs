// Curated, non-canonical names. Each sex and age has its own pronounceable pool.
const pool = names => names.split(' ');

export const nameData = {
    human: {
        given: {
            male: {
                child: pool('Adel Bren Corin Deren Elven Emon Joren Lend Neris Oren Remar Tavin'),
                young: pool('Alven Bereth Dalcen Edrin Elian Galen Jorvan Leoric Maren Rivan Seren Tivor'),
                adult: pool('Almer Bastian Celdan Darion Edran Garric Jareth Lenvar Merren Ordan Ravell Tevran'),
                elder: pool('Ademar Baldren Carven Darnel Eldemar Faldor Gervan Lodran Merval Osmar Roldan Severin'),
            },
            female: {
                child: pool('Ada Belin Ceri Dela Ena Fira Jessa Lina Neri Orla Rena Tessa'),
                young: pool('Alena Belora Cirelle Delian Elina Faren Jeselle Liora Meline Narell Rovena Tivelle'),
                adult: pool('Adelira Berenna Celandra Desmera Elvara Feralia Jorena Laviora Mavelle Neralis Rosmira Velandra'),
                elder: pool('Alverna Bevarna Cendria Dornella Esmara Faleria Gervella Ismerin Lavendra Merenna Rosalda Severna'),
            },
        },
        surnames: pool('Valtrena Lornell Castavel Arvendale Miraven Sernath Dervell Rivel'),
    },
    elf: {
        given: {
            male: {
                child: pool('Aerin Eil Anel Irian Leith Naen Orel Riel Saen Thaen Vael Yrin'),
                young: pool('Aelvir Aerlin Caeloth Eivarn Ethiren Falaen Laerion Maelor Nelyth Othiel Raelir Vaethin'),
                adult: pool('Aenvar Aerlien Belthir Caelvar Elandhir Erelorn Haelion Ilyrion Laethon Merenil Raelvor Vaelien'),
                elder: pool('Aerenth Althair Avenlir Eilvaron Elothir Irdhael Laevarn Naereth Orithael Saelion Vaelornir Ylaethar'),
            },
            female: {
                child: pool('Aela Eniel Eri Ilya Laia Liss Niel Orea Saia Thia Vae Ylne'),
                young: pool('Aeriel Alisse Caelia Eiralen Elenya Faelis Ilaia Lethiel Naelia Orae Saelle Velya'),
                adult: pool('Aelaeris Eiravelle Ilyara Laeneth Laesira Melithiel Naerisa Oraelis Saeryn Thaelira Vaelisse Ylthiel'),
                elder: pool('Aerendra Aeloria Eirandhel Ereliss Faelirya Ilyrith Laenoria Naerelle Olyrien Taliaeth Vaelirien Yserael'),
            },
        },
        surnames: pool('Aenlith Elvarien Faloriel Hylenor Laethil Orylenn Sylvaer Veylith'),
    },
    halfElf: {
        given: {
            male: {
                child: pool('Arlen Brial Calen Dain Eliar Evren Iven Kael Liron Mair Orin Savel'),
                young: pool('Alrien Caelin Daeron Elvenor Irianor Jaerin Kavin Larel Loriel Maerin Selvar Teiren'),
                adult: pool('Arelian Cailen Dariel Erenvar Galrian Iveran Joreth Lioran Maravel Narel Selrian Terion'),
                elder: pool('Alverien Brelanor Celdrien Darovel Elaren Ivariel Jarethin Lorenvar Meridan Noravel Rathiel Varenor'),
            },
            female: {
                child: pool('Alyen Brina Caia Doria Elin Evin Isa Liri Maia Nella Oria Selin'),
                young: pool('Avelin Caelira Danelle Elaria Errin Ivena Jaela Leriel Meria Naelin Oralie Teira'),
                adult: pool('Alirel Arvella Delira Elarenni Evarielle Iriel Joriel Larelia Merenel Neria Saelora Virelle'),
                elder: pool('Aralienne Brelina Caelest Dovelia Elandra Ilveria Loranel Merellia Nairanda Orvienne Raelena Valeriel'),
            },
        },
        surnames: pool('Ashmere Lareth Fenvale Briarden Elverell Mirthan Wrenvale Selovar'),
    },
    dwarf: {
        given: {
            male: {
                child: pool('Brann Darn Dern Drav Grann Kern Korr Marv Ordek Renn Torm Varn'),
                young: pool('Branik Darek Derval Durkan Falkren Grendar Keldan Korrin Mergan Orsam Torvek Vadrin'),
                adult: pool('Barend Breldan Dalkor Drustan Garnok Grimdal Kargan Keldrum Mordal Ordmund Tharvik Vargan'),
                elder: pool('Ardmor Bardek Dalmund Drennar Galdorin Grendel Khorndal Korvund Mardek Ordal Thordren Vardrum'),
            },
            female: {
                child: pool('Breda Darna Drevi Edna Ferda Grena Hild Ketta Marla Orlaith Runa Varda'),
                young: pool('Brenda Dervi Driska Elka Freyda Greda Herva Keldra Marna Orsika Rudra Verda'),
                adult: pool('Arndra Belkra Darsel Drevna Erda Grisel Helvara Kerlina Marda Ordelda Thessa Vargra'),
                elder: pool('Barhild Dalmara Drevhild Endara Garnhild Haldra Kordela Marnhild Ordelin Ryldra Vardela Verhild'),
            },
        },
        surnames: pool('Ardrek Brekval Durnfell Gardem Karsen Mordrek Ruskarn Veldrun'),
    },
    gnome: {
        given: {
            male: {
                child: pool('Bemi Birn Dovi Fendel Finlo Jorik Kebi Lint Minel Nomi Pever Zim'),
                young: pool('Berrik Daven Felkin Gerren Jorven Kelnik Linver Nerin Orvik Parnik Triven Zerin'),
                adult: pool('Brennick Delvin Fenvar Glimer Herdan Kelvorn Merind Pellor Rendik Tarven Velkin Zervin'),
                elder: pool('Barlen Brevnik Corvlin Edrivel Fenander Gervel Keldrin Melnar Orveth Pelven Tervan Zinver'),
            },
            female: {
                child: pool('Bina Deli Fera Jivi Kelli Leva Mera Nemi Pella Rivi Selli Vina'),
                young: pool('Belvi Delina Firen Jessa Kessi Lirvi Melka Nerissa Piri Selka Tavia Zevi'),
                adult: pool('Brelina Delsie Felira Ilverin Kelsa Lindri Mavisa Nemira Rilven Selina Tavira Velvi'),
                elder: pool('Aravel Belsira Dervelle Fenessa Kevera Lilvera Melvera Nyrisel Orvena Pelindra Tinvera Zirelle'),
            },
        },
        surnames: pool('Bellner Fenver Kivell Liskin Mellor Nessel Rivven Virett'),
    },
    halfling: {
        given: {
            male: {
                child: pool('Bram Cedd Denny Ebb Fen Jory Lark Merlo Ned Ollin Ron Wren'),
                young: pool('Alden Berrin Coby Eben Ferrin Harl Jebin Lowen Merrit Orren Rolin Tallen'),
                adult: pool('Arlen Barrow Cedric Elson Ferren Hadden Jerram Lowric Merwin Ordel Rowan Tervin'),
                elder: pool('Admer Barlen Corbert Eldric Ferwin Godren Harold Lorcan Merrow Oaklen Rowland Werrin'),
            },
            female: {
                child: pool('Alma Bess Caddie Della Eden Faye Gilly Hettie Linn Lottie Nell Willa'),
                young: pool('Arla Brea Connie Eira Elma Fennel Hilda Jessa Linna Meggie Olla Rilla'),
                adult: pool('Alwen Bellia Cora Elwina Fenna Grisel Lenna Maribel Nerys Olwen Rivelle Tilda'),
                elder: pool('Adeline Bethwen Cecily Elinor Fennara Gwendel Hesper Lillian Meriel Odelia Roswen Winna'),
            },
        },
        surnames: pool('Aldwick Brenby Fenmore Haymere Mossden Reedwell Thornwick Wilmere'),
    },
    halfOrc: {
        given: {
            male: {
                child: pool('Aruk Brak Darr Drok Gar Harn Kerr Krag Rask Rok Targ Vruk'),
                young: pool('Arvek Borak Dagrul Drovak Garek Harek Karnuk Kravok Morak Ruzek Tarkun Vorkan'),
                adult: pool('Ardakar Borzek Draugan Durnak Garvek Horgal Korzan Mardruk Ravgor Tarkesh Vardok Zurgan'),
                elder: pool('Arkhun Barzun Dargor Dravak Gharon Harthuk Kazdren Khorvak Marzun Rakhur Urkhan Vurdan'),
            },
            female: {
                child: pool('Adra Brona Dara Dreka Garra Hara Kara Kreva Morga Rava Sarka Vesa'),
                young: pool('Avara Berka Dargia Dravka Gresha Harka Karza Merga Narza Rucha Selka Vorra'),
                adult: pool('Arzhela Bazhra Darvka Drashka Gharza Hadria Kargra Mavrakha Narvessa Rashka Tharza Urvasha'),
                elder: pool('Arvendra Barzhela Dargara Drazhel Gharvra Harzuna Karvessa Marzekha Orzadra Rakhara Urzhela Verasha'),
            },
        },
        surnames: pool('Arzrek Bravorn Dargven Kharnek Marzuk Orvash Tarkev Vardesh'),
    },
};